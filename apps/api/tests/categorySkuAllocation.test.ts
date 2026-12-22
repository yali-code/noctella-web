import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { ensureSchema } from "../src/db/migrate";
import * as sqliteSchema from "../src/db/schema.sqlite";
import * as postgresSchema from "../src/db/schema.postgres";
import { allocateCategorySkuInTransaction, resolveCategorySkuPrefix, stockCategoryOptions } from "../src/repositories/product-write/categorySku";
import { allocateNextProductSkuInTransaction } from "../src/repositories/product-write/drizzle";
import { createAiIntakeApplyTransactionCapabilityForDb } from "../src/services/aiIntakeApplyTransactionCapabilityForDb";
import { stockAcceptanceUseCase } from "../src/use-cases/ai-intake-stock-acceptance/useCases";
import { computePhotoSetFingerprint } from "../src/ai-intake/photoSetFingerprint";
import { ProductType } from "@noctella/shared";
import { OutboxEventType } from "../src/domain/outboxContracts";
import { createPostgresTestDb, postgresTestConfigured, type PostgresTestDb } from "./postgresTestDb";
import { configureCategorySkuCodes } from "../src/services/categorySkuConfiguration";
import { fork } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { enqueueAiSalesPreparationInTransaction } from "../src/services/aiSalesPreparationOutbox";

const nodes = [
  { id: "root", name: "Cameras & Optics", parentId: null, isActive: true },
  { id: "dig", name: "Digital Cameras", parentId: "root", isActive: true },
  { id: "fil", name: "Film Cameras", parentId: "root", isActive: true },
];
const codes = [
  { categoryId: "root", parentCategoryId: null, code: "Cam" },
  { categoryId: "dig", parentCategoryId: "root", code: "dig" },
  { categoryId: "fil", parentCategoryId: "root", code: "fil" },
];
describe("identity-bound category prefix", () => {
  it("executes the asynchronous outbox insert's lazy thenable with PG-compatible values", async () => {
    let executed = false, values: any;
    const tx = { insert: () => ({ values: (input: any) => { values = input; return { then: (resolve: any) => { executed = true; resolve(); } }; } }) };
    const promise = enqueueAiSalesPreparationInTransaction(tx, { outboxEvents: {} }, "asynchronous", { productId: "p", intakeId: "i" });
    expect(promise).toBeInstanceOf(Promise);
    await promise;
    expect(executed).toBe(true);
    expect(values).toMatchObject({ eventType: OutboxEventType.AiSalesPreparationRequested, payload: { productId: "p", intakeId: "i" } });
    for (const key of ["availableAt", "createdAt", "updatedAt"]) expect(values[key]).toBeInstanceOf(Date);
  });
  it("preserves the attached proposal's 53 identities, 41 leaves and exact source checksum", () => {
    const directory = path.resolve(__dirname, "../../../docs/category-sku-allocation");
    const proposal = JSON.parse(fs.readFileSync(path.join(directory, "approved-codes.json"), "utf8"));
    expect(crypto.createHash("sha256").update(fs.readFileSync(path.join(directory, "NOCTELLA_CATEGORY_SKU_CODE_PROPOSAL.csv"))).digest("hex")).toBe(proposal.sourceSha256);
    expect(proposal.codes).toHaveLength(53); expect(proposal.allowedLeafIds).toHaveLength(41);
    const proposedNodes = proposal.codes.map((code: any) => ({ id: code.categoryId, name: "Editable name", parentId: code.parentCategoryId, isActive: true }));
    const prefixes = proposal.allowedLeafIds.map((id: string) => resolveCategorySkuPrefix(proposedNodes, proposal.codes, id));
    expect(new Set(prefixes).size).toBe(41); expect(prefixes).toContain("Cam-dig");
  });
  it("resolves Cam-dig independently of names and slugs and displays the full hierarchy", () => {
    expect(resolveCategorySkuPrefix(nodes, codes, "dig")).toBe("Cam-dig");
    expect(resolveCategorySkuPrefix(nodes.map(node => ({ ...node, name: "Renamed" })), codes, "dig")).toBe("Cam-dig");
    expect(stockCategoryOptions(nodes, codes, true)).toContainEqual({ id: "dig", name: "Digital Cameras", path: "Cameras & Optics > Digital Cameras", skuPrefix: "Cam-dig", stockAcceptanceAllowed: true });
  });
  it("rejects missing/root/inactive/non-leaf/cyclic/reparented/ambiguous/uncoded paths", () => {
    for (const id of ["absent", "root"]) expect(() => resolveCategorySkuPrefix(nodes, codes, id)).toThrow();
    for (const id of ["root", "dig"]) expect(() => resolveCategorySkuPrefix(nodes.map(node => ({ ...node, isActive: node.id !== id })), codes, "dig")).toThrow();
    expect(() => resolveCategorySkuPrefix([...nodes, { id: "hidden", name: "Archived child", parentId: "dig", isActive: false }], codes, "dig")).toThrow();
    expect(() => resolveCategorySkuPrefix(nodes.map(node => ({ ...node, parentId: node.id === "root" ? "dig" : node.parentId })), codes, "dig")).toThrow();
    expect(() => resolveCategorySkuPrefix(nodes, codes.map(code => ({ ...code, parentCategoryId: code.categoryId === "dig" ? "other" : code.parentCategoryId })), "dig")).toThrow();
    expect(() => resolveCategorySkuPrefix(nodes, [...codes, { categoryId: "other", parentCategoryId: "root", code: "dig" }], "dig")).toThrow();
    expect(() => resolveCategorySkuPrefix(nodes, [...codes, { categoryId: "other-root", parentCategoryId: null, code: "Cam" }], "dig")).toThrow();
    expect(() => resolveCategorySkuPrefix(nodes, [], "dig")).toThrow();
    expect(() => resolveCategorySkuPrefix(nodes, codes.map(code => ({ ...code, code: "bad-code" })), "dig")).toThrow();
    expect(stockCategoryOptions(nodes, codes, true).find(node => node.id === "root")?.stockAcceptanceAllowed).toBe(false);
  });
});

it("serializes first allocations on four independent SQLite processes/connections", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "noctella-sku-test-"));
  const filename = path.join(directory, "disposable.sqlite");
  const sqlite = new Database(filename); ensureSchema(sqlite); sqlite.pragma("journal_mode = WAL");
  const db = drizzle(sqlite, { schema: sqliteSchema });
  db.insert(sqliteSchema.categories).values(nodes.map(node => ({ ...node, slug: node.id }))).run();
  db.insert(sqliteSchema.categorySkuCodes).values(codes).run();
  sqlite.close();
  const workers = Array.from({ length: 4 }, () => fork(path.join(__dirname, "fixtures/categorySkuWorker.cjs"), [filename], { execArgv: ["--require", "tsx/cjs"], stdio: ["ignore", "ignore", "pipe", "ipc"] }));
  try {
    const resultPromises = workers.map(worker => new Promise<string>((resolve, reject) => {
      worker.on("message", (value: any) => { if (value.sku) resolve(value.sku); if (value.error) reject(new Error(value.error)); });
      worker.once("error", reject); worker.once("exit", code => { if (code !== 0) reject(new Error(`Worker exit ${code}`)); });
    }));
    await Promise.all(workers.map(worker => new Promise<void>((resolve, reject) => { worker.on("message", (value: any) => { if (value.ready) resolve(); }); worker.once("error", reject); worker.once("exit", code => { if (code !== 0) reject(new Error(`Worker startup ${code}`)); }); })));
    workers.forEach(worker => worker.send({ start: true }));
    expect((await Promise.all(resultPromises)).sort()).toEqual([1, 2, 3, 4].map(n => `Cam-dig-000${n}`));
  } finally {
    await Promise.all(workers.map(worker => new Promise<void>(resolve => { if (worker.exitCode !== null) return resolve(); worker.once("exit", () => resolve()); worker.kill(); })));
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 30000);

for (const driver of ["sqlite", "postgres"] as const) {
  describe.skipIf(driver === "postgres" && !postgresTestConfigured)(`category SKU transaction contract: ${driver}`, () => {
    let db: any, schema: any, sqlite: Database.Database | undefined, pg: PostgresTestDb | undefined;
    const execution = driver === "sqlite" ? "synchronous" : "asynchronous";
    const now = new Date("2026-12-22T00:00:00.000Z");
    beforeEach(async () => {
      vi.stubEnv("AI_INTAKE_CATEGORY_SKU_ENABLED", "true");
      if (driver === "sqlite") { sqlite = new Database(":memory:"); ensureSchema(sqlite); db = drizzle(sqlite, { schema: sqliteSchema }); schema = sqliteSchema; }
      else { pg = await createPostgresTestDb("0050_category_sku_codes.sql"); db = pg.db; schema = postgresSchema; }
      await db.insert(schema.categories).values(nodes.map(node => ({ ...node, slug: node.id, isActive: driver === "postgres" ? 1 : true })));
      await db.insert(schema.categorySkuCodes).values(codes);
    }, 60000);
    afterEach(async () => { sqlite?.close(); await pg?.close(); sqlite = undefined; pg = undefined; vi.unstubAllEnvs(); });
    const transaction = (work: (tx: any) => any) => db.transaction(work, driver === "sqlite" ? { behavior: "immediate" } : undefined);
    const allocate = (categoryId = "dig") => transaction(tx => allocateCategorySkuInTransaction(tx, schema, execution, categoryId));
    const seedProduct = (sku: string, id = sku) => db.insert(schema.products).values({ id, sku, title: id, slug: id, categoryId: "dig", type: ProductType.UniqueItem, status: "archived", stockQuantity: 0 });
    async function ready(id: string) {
      await db.insert(schema.aiProductIntakes).values({ id, createdByAdminUserId: "synthetic-admin" });
      await db.insert(schema.aiIntakeProposals).values({ id: `proposal-${id}`, intakeId: id, titleDecision: "accepted", titleValue: `Synthetic ${id}`, photoSetFingerprint: computePhotoSetFingerprint([]), generatedAt: driver === "postgres" ? now : now.toISOString(), providerName: "offline", promptVersion: "test", updatedAt: driver === "postgres" ? now : now.toISOString() });
      return { intakeId: id, categoryId: "dig", type: ProductType.UniqueItem, actorId: "synthetic-admin", expectedProposalUpdatedAt: now.toISOString(), purchaseCost: 10 };
    }
    const accept = (input: Awaited<ReturnType<typeof ready>>) => stockAcceptanceUseCase(createAiIntakeApplyTransactionCapabilityForDb(db, driver), input);
    if (driver === "postgres") it("holds the hierarchy lock until allocation's transaction commits", async () => {
      let release!: () => void, signal!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      const ready = new Promise<void>(resolve => { signal = resolve; });
      const allocation = db.transaction(async (tx: any) => {
        const sku = await allocateCategorySkuInTransaction(tx, schema, execution, "dig");
        signal(); await held; return sku;
      });
      // Surface an early allocation failure instead of hanging on the readiness signal.
      await Promise.race([ready, allocation.then(() => undefined)]);
      const client = await pg!.pool.connect();
      try {
        await client.query("SET statement_timeout = '150ms'");
        await expect(client.query("UPDATE categories SET is_active = 0 WHERE id = 'root'")).rejects.toMatchObject({ code: "57014" });
      } finally { await client.query("SET statement_timeout = 0"); client.release(); release(); }
      expect(await allocation).toBe("Cam-dig-0001");
      expect((await db.select().from(schema.categories).where(eq(schema.categories.id, "root")))[0].isActive).toBe(1);
    });
    it("starts unused namespaces at 0001, allocates independent persistent counters and preserves NOC", async () => {
      expect(await allocate()).toBe("Cam-dig-0001");
      expect(await allocate("fil")).toBe("Cam-fil-0001");
      expect(await allocate()).toBe("Cam-dig-0002");
      expect(await transaction(tx => allocateNextProductSkuInTransaction(tx, schema, execution))).toBe("NOC-000001");
    });
    it("reconciles all existing numeric suffixes every time and never rewinds or rewrites legacy rows", async () => {
      await seedProduct("Cam-dig-0019"); await seedProduct("NOC-000199"); await seedProduct("MANUAL-OLD");
      await seedProduct("Cam-dig-8"); await seedProduct("Cam-dig-ABC");
      const before = await db.select().from(schema.products);
      expect(await allocate()).toBe("Cam-dig-0020");
      await seedProduct("Cam-dig-30000");
      expect(await allocate()).toBe("Cam-dig-30001");
      await db.update(schema.productSkuSequence).set({ nextValue: 40000 }).where(eq(schema.productSkuSequence.id, "category:Cam-dig"));
      expect(await allocate()).toBe("Cam-dig-40000");
      expect((await db.select().from(schema.products)).filter((row: any) => row.id !== "Cam-dig-30000")).toEqual(before);
      expect(await transaction(tx => allocateNextProductSkuInTransaction(tx, schema, execution))).toBe("NOC-000200");
      await expect(db.insert(schema.products).values({ id: "duplicate", sku: "MANUAL-OLD", title: "Duplicate", slug: "duplicate", categoryId: "dig", type: ProductType.UniqueItem })).rejects.toThrow();
    });
    it("fails closed for oversized namespace evidence without advancing a counter", async () => {
      await seedProduct("Cam-dig-999999999999999999999");
      await expect(Promise.resolve().then(() => allocate())).rejects.toThrow(/exhausted/);
      expect(await db.select().from(schema.productSkuSequence)).toHaveLength(0);
    });
    it("rolls back allocation on product validation failure, then accepts once and retries without writes", async () => {
      const input = await ready("retry");
      await expect(accept({ ...input, priceEur: -1 } as any)).rejects.toThrow();
      for (const table of [schema.products, schema.productSkuSequence, schema.stockMovements, schema.outboxEvents]) expect(await db.select().from(table)).toHaveLength(0);
      const first = await accept(input);
      expect((await db.select().from(schema.products))[0]).toMatchObject({ id: first.productId, sku: "Cam-dig-0001", stockQuantity: 1 });
      const tables = [schema.products, schema.productSkuSequence, schema.stockMovements, schema.outboxEvents, schema.aiProductIntakes];
      const before = await Promise.all(tables.map(table => db.select().from(table)));
      // Already Applied retry is independent of category/code changes and stale input tokens.
      await db.delete(schema.categorySkuCodes);
      expect(await accept({ ...input, categoryId: "missing", expectedProposalUpdatedAt: "stale" })).toEqual({ created: false, productId: first.productId });
      expect(await Promise.all(tables.map(table => db.select().from(table)))).toEqual(before);
    });
    it("allocates concurrently across intakes, and serializes simultaneous retries of the same intake", async () => {
      const inputs = await Promise.all(["one", "two", "three", "four"].map(ready));
      const results = await Promise.all(inputs.map(accept));
      expect(new Set(results.map(result => result.productId)).size).toBe(4);
      expect((await db.select().from(schema.products)).map((row: any) => row.sku).sort()).toEqual([1, 2, 3, 4].map(n => `Cam-dig-000${n}`));
      const input = await ready("same");
      const retries = await Promise.all([accept(input), accept(input)]);
      expect(retries[0].productId).toBe(retries[1].productId);
      expect(retries.filter(result => result.created)).toHaveLength(1);
      expect(await db.select().from(schema.stockMovements)).toHaveLength(5);
      expect(await db.select().from(schema.outboxEvents).where(eq(schema.outboxEvents.eventType, OutboxEventType.AiSalesPreparationRequested))).toHaveLength(5);
    });
    it("rejects inactive paths atomically and leaves manual/feature-OFF Stock Acceptance on NOC", async () => {
      const input = await ready("off");
      await db.update(schema.categories).set({ isActive: driver === "postgres" ? 0 : false }).where(eq(schema.categories.id, "root"));
      await expect(accept(input)).rejects.toThrow(/active coded leaf/);
      expect(await db.select().from(schema.productSkuSequence)).toHaveLength(0);
      vi.stubEnv("AI_INTAKE_CATEGORY_SKU_ENABLED", "false");
      await accept(input);
      expect((await db.select().from(schema.products))[0].sku).toBe("NOC-000001");
    });
    it("migration is additive and idempotent and preserves products, photos, accounting and marketplace data", async () => {
      await seedProduct("LEGACY");
      if (driver === "sqlite") await db.insert(schema.productErpMetadata).values({ productId: "LEGACY", barcodeValue: "EXISTING-BARCODE", purchaseSource: "Historical purchase", invoiceReferenceNumber: "OLD-INVOICE" });
      else {
        // Existing PG foundation has only a timestamptz product_id in this table,
        // not SQLite's barcode/acquisition columns. Preserve its real baseline shape;
        // do not silently repair it or claim PG barcode-column coverage.
        await pg!.pool.query("INSERT INTO product_erp_metadata(product_id) VALUES ('2001-01-01T00:00:00Z'::timestamptz)");
      }
      await db.insert(schema.stockMovements).values({ id: "historical-movement", productId: "LEGACY", type: "manual_adjustment", quantityDelta: 1, stockBefore: 0, stockAfter: 1, note: "Historical transaction" });
      await db.insert(schema.productImages).values({ id: "legacy-image", productId: "LEGACY", url: "/historical.jpg", altText: "Historical", sortOrder: 3 });
      await db.insert(schema.productPhotos).values({ id: "photo", productId: "LEGACY", url: "/photo.webp", thumbnailUrl: "/thumb.webp", filename: "photo.webp", mimeType: "image/webp", sizeBytes: 123, width: 10, height: 10, storageKey: "original-key", thumbnailStorageKey: "original-thumb-key" });
      await db.insert(schema.marketplaceConnections).values({ id: "synthetic", channel: "ebay", accountLabel: "offline-fixture", status: "disconnected" });
      await db.insert(schema.externalListings).values({ id: "listing", productId: "LEGACY", channel: "ebay", connectionId: "synthetic", externalListingId: "old-marketplace-id", externalStatus: "active", payloadSnapshot: driver === "postgres" ? { sku: "LEGACY" } : JSON.stringify({ sku: "LEGACY" }), publishedAt: driver === "postgres" ? now : now.toISOString() });
      const tables = [schema.products, schema.productPhotos, schema.productImages, schema.productErpMetadata, schema.stockMovements, schema.externalListings];
      const before = await Promise.all(tables.map(table => db.select().from(table)));
      if (sqlite) ensureSchema(sqlite);
      else {
        // Verify THIS additive migration's idempotency, not unrelated historical
        // migrations (e.g. 0033 intentionally has a one-time ADD COLUMN).
        const migration = fs.readFileSync(path.join(__dirname, "../src/db/postgres-migrations/0050_category_sku_codes.sql"), "utf8");
        await pg!.pool.query(migration); await pg!.pool.query(migration);
      }
      await allocate();
      expect(await Promise.all(tables.map(table => db.select().from(table)))).toEqual(before);
      expect(await db.select().from(schema.categorySkuCodes)).toHaveLength(3);
    });
    it("does not regenerate a new SKU when the product is later recategorized", async () => {
      const input = await ready("recategorize"); const first = await accept(input);
      const before = (await db.select().from(schema.products))[0];
      await db.update(schema.products).set({ categoryId: "fil" }).where(eq(schema.products.id, first.productId));
      const after = (await db.select().from(schema.products))[0];
      expect(after).toEqual({ ...before, categoryId: "fil" });
      expect(await accept({ ...input, categoryId: "fil" })).toEqual({ created: false, productId: first.productId });
      expect((await db.select().from(schema.products))[0]).toEqual(after);
      expect(await db.select().from(schema.productSkuSequence)).toHaveLength(1);
    });
    it("rolls back product, SKU, inventory and durable outbox on failure after enqueue", async () => {
      const input = await ready("late-failure");
      const capability = createAiIntakeApplyTransactionCapabilityForDb(db, driver);
      const failing = { ...capability, runWithLockedIntake: (id: string, work: any) => capability.runWithLockedIntake(id, ctx => work({ ...ctx, applyIntake: () => { throw new Error("synthetic late failure"); } })) };
      await expect(stockAcceptanceUseCase(failing, input)).rejects.toThrow("synthetic late failure");
      for (const table of [schema.products, schema.productSkuSequence, schema.stockMovements, schema.outboxEvents]) expect(await db.select().from(table)).toHaveLength(0);
      expect((await db.select().from(schema.aiProductIntakes))[0]).toMatchObject({ status: "open", resultProductId: null });
      await accept(input);
      expect((await db.select().from(schema.products))[0].sku).toBe("Cam-dig-0001");
    });
    it("configures codes only with explicit apply, is idempotent and refuses mapping changes", async () => {
      await db.delete(schema.categorySkuCodes);
      const proposal = { codes, allowedLeafIds: ["dig", "fil"] };
      expect(await configureCategorySkuCodes(db, schema, driver, proposal)).toMatchObject({ applied: false, additions: 3 });
      expect(await db.select().from(schema.categorySkuCodes)).toHaveLength(0);
      expect(await configureCategorySkuCodes(db, schema, driver, proposal, true)).toMatchObject({ applied: true, additions: 3 });
      expect(await configureCategorySkuCodes(db, schema, driver, proposal, true)).toMatchObject({ applied: true, additions: 0 });
      await expect(configureCategorySkuCodes(db, schema, driver, { ...proposal, codes: codes.map(code => ({ ...code, code: code.categoryId === "dig" ? "new" : code.code })) }, true)).rejects.toThrow(/immutable/);
      expect(await allocate()).toBe("Cam-dig-0001");
    });
  });
}
