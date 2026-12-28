import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { ProductStatus, ProductType } from "@noctella/shared";
import { createTestDb } from "./testDb";
import * as schema from "../src/db/schema";
import { createEbayStatementRepository } from "../src/repositories/ebay-statement/factory";
import type { EbayStatementRowRecord } from "../src/repositories/ebay-statement/types";
import { previewEbayReportSales, processEbayReportSales, resolveEbayReportSale } from "../src/services/marketplaceReportSales";
import { planEbayReportSales, skuCandidates } from "../src/use-cases/marketplace-report/ebaySales";

let db: any;
const now = "2026-12-27T10:00:00.000Z";

async function product(id: string, sku: string, stock = 1, status = ProductStatus.Draft, title = `Vintage Product ${id}`) {
  await db.insert(schema.products).values({ id, sku, title, slug: id, type: ProductType.UniqueItem, status, stockQuantity: stock, priceEur: null, createdAt: now, updatedAt: now });
}

function sale(overrides: Partial<EbayStatementRowRecord> = {}): EbayStatementRowRecord {
  const transactionId = overrides.transactionId ?? "T1";
  return {
    id: `order:${transactionId}`, rowType: "Order", transactionDate: "2026-11-10", orderNumber: "26-1", transactionId, referenceId: null, itemId: "ITEM1",
    title: "Vintage Canon IXUS Digital Camera", customLabel: "DIG · NOC-000001", shipCountry: "US", shipCity: "Austin", quantity: 1,
    itemSubtotalUsd: 100, shippingUsd: 20, ebayTaxUsd: 8, feesUsd: 15, grossUsd: 120, netEur: 90, exchangeRate: 0.9, fundsStatus: "paid_out",
    payoutId: null, payoutDate: null, description: null, ...overrides,
  };
}

async function statement(...rows: EbayStatementRowRecord[]) {
  const repository = createEbayStatementRepository("sqlite", db);
  for (const row of rows) await repository.insertRow(row, now);
}

const stock = async (id: string) => (await db.select().from(schema.products).where(eq(schema.products.id, id)))[0].stockQuantity;
const movements = async (id: string) => (await db.select().from(schema.stockMovements).where(eq(schema.stockMovements.productId, id))).length;

beforeEach(() => { db = createTestDb(); });

describe("SKU candidates", () => {
  it("reads a SKU behind a display prefix and keeps exact SKUs", () => {
    expect(skuCandidates("DEC · NOC-000119")).toContain("NOC-000119");
    expect(skuCandidates("Cam-dig-0001")).toContain("CAM-DIG-0001");
    expect(skuCandidates("NOC-0002")).toContain("NOC-000002");
    expect(skuCandidates("noc 2")).toContain("NOC-000002");
    expect(skuCandidates("DEC · NOC-000119")).not.toContain("NOC-000000");
    expect(skuCandidates("XNOC-0002")).not.toContain("NOC-000002");
    expect(skuCandidates(null)).toEqual([]);
  });
});

describe("eBay report sales to stock", () => {
  it("imports a matched sale once: stock goes down through the canonical order, a repeat changes nothing", async () => {
    await product("p1", "NOC-000001");
    await statement(sale(), { ...sale(), id: "fee:F1", rowType: "Other fee", transactionId: null, referenceId: "F1", netEur: -4, feesUsd: 4.4, quantity: null });
    const preview = await previewEbayReportSales(db);
    expect(preview.summary.ready).toBe(1);
    expect(preview.lines[0]).toMatchObject({ status: "ready", subtotalEur: 90, shippingEur: 18, marketplaceFeeEur: 13.5, adFeeEur: 4, product: { sku: "NOC-000001" } });

    expect(await processEbayReportSales(db)).toEqual({ imported: 1, failed: [] });
    expect(await stock("p1")).toBe(0);
    const [order] = await db.select().from(schema.orders);
    expect(order).toMatchObject({ subtotalAmount: 90, shippingAmount: 18, totalAmount: 108, paymentProvider: "marketplace", guestEmail: "marketplace@example.invalid" });
    expect(JSON.stringify(order)).not.toContain("Austin Street");
    const [decision] = await db.select().from(schema.marketplaceReportSales);
    expect(decision).toMatchObject({ id: "ebay:T1", decision: "imported", internalOrderId: order.id, productId: "p1", currency: "USD", shipCountry: "US", shipCity: "Austin" });
    expect(await db.select().from(schema.marketplaceConnections)).toEqual([]);
    const movementCount = await movements("p1");

    expect(await processEbayReportSales(db)).toEqual({ imported: 0, failed: [] });
    expect(await stock("p1")).toBe(0);
    expect(await movements("p1")).toBe(movementCount);
    expect((await previewEbayReportSales(db)).summary).toMatchObject({ ready: 0, imported: 1 });
  });

  it("never touches sales before the cut-over date", async () => {
    await product("p1", "NOC-000001");
    await statement(sale({ transactionDate: "2026-10-31" }));
    expect((await previewEbayReportSales(db)).summary).toMatchObject({ ready: 0, beforeCutover: 1 });
    expect((await processEbayReportSales(db)).imported).toBe(0);
    expect(await stock("p1")).toBe(1);
  });

  it("sends unknown SKUs, zero stock, archived products and odd quantities to review without moving stock", async () => {
    await product("p1", "NOC-000001", 0);
    await product("p2", "NOC-000002", 1, ProductStatus.Archived);
    await statement(
      sale(),
      sale({ transactionId: "T2", customLabel: "NOC-000002" }),
      sale({ transactionId: "T3", customLabel: "STM-GER-005" }),
      sale({ transactionId: "T4", customLabel: null }),
      sale({ transactionId: "T5", customLabel: "NOC-000001", quantity: 2 }),
      sale({ transactionId: "T6", quantity: null }),
    );
    const preview = await previewEbayReportSales(db);
    expect(preview.summary).toMatchObject({ ready: 0, needsReview: 6 });
    expect(preview.lines.map((line) => line.reason)).toEqual(expect.arrayContaining(["NOC-000001 has no stock", "NOC-000002 is archived", "No product with SKU STM-GER-005", "No SKU on the eBay listing", "Quantity 2: check manually", "Quantity unknown: save this report again"]));
    expect((await processEbayReportSales(db)).imported).toBe(0);
    expect(await movements("p1")).toBe(0);
  });

  it("lets the owner confirm a product, remembers the listing, or mark a sale as not in the ERP", async () => {
    await product("p1", "NOC-000001", 1, ProductStatus.Draft, "Vintage Canon IXUS Digital Camera Silver");
    await product("p2", "NOC-000002");
    await statement(sale({ customLabel: null }), sale({ transactionId: "T2", customLabel: null, itemId: "ITEM2", title: "Leica self timer" }));
    const first = (await previewEbayReportSales(db)).lines.find((line) => line.id === "ebay:T1")!;
    expect(first.suggestions[0]).toMatchObject({ sku: "NOC-000001" });

    // The owner can type the ERP SKU (any letter case) instead of the product ID.
    await expect(resolveEbayReportSale(db, "ebay:T1", { type: "confirm", productId: " noc-000001 " })).resolves.toEqual({ id: "ebay:T1", status: "imported" });
    expect(await stock("p1")).toBe(0);
    // A second sale of the same remembered listing finds the product, which is now sold out, so it waits for review.
    await statement(sale({ transactionId: "T9", customLabel: null }));
    expect((await previewEbayReportSales(db)).lines.find((line) => line.id === "ebay:T9")).toMatchObject({ status: "needs_review", matchMethod: "listing", product: { id: "p1" }, reason: "NOC-000001 has no stock" });

    await expect(resolveEbayReportSale(db, "ebay:T2", { type: "not_in_erp" })).resolves.toEqual({ id: "ebay:T2", status: "not_in_erp" });
    expect(await stock("p2")).toBe(1);
    await expect(resolveEbayReportSale(db, "ebay:T2", { type: "confirm", productId: "p2" })).rejects.toThrow("already decided");
    expect((await previewEbayReportSales(db)).summary).toMatchObject({ imported: 1, notInErp: 1, needsReview: 1 });
  });

  it("refuses to confirm a product without stock", async () => {
    await product("p1", "NOC-000001", 0);
    await statement(sale({ customLabel: null }));
    await expect(resolveEbayReportSale(db, "ebay:T1", { type: "confirm", productId: "p1" })).rejects.toThrow("has no stock");
    expect(await movements("p1")).toBe(0);
  });

  it("matches a later sale of a remembered listing", () => {
    const lines = planEbayReportSales([sale({ customLabel: null })], [{ id: "p1", sku: "NOC-000001", title: "x", stockQuantity: 1, status: "draft" }], new Map([["ITEM1", "p1"]]), []);
    expect(lines[0]).toMatchObject({ status: "ready", matchMethod: "listing" });
  });
});
