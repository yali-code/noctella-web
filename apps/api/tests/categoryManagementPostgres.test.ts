import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCategory, updateCategory, deleteCategory, getCategoryById, archiveCategory, restoreCategory } from "../src/services/categories";
import { createPostgresTestDb, postgresTestConfigured, type PostgresTestDb } from "./postgresTestDb";

// Runs only against the existing explicitly disposable test-DB harness. Never falls back to DATABASE_URL.
describe.skipIf(!postgresTestConfigured)("category management PostgreSQL runtime", () => {
  let harness: PostgresTestDb;
  beforeEach(async () => {
    harness = await createPostgresTestDb();
    vi.stubEnv("DATABASE_DRIVER", "postgres");
    vi.stubEnv("DATABASE_URL", process.env.POSTGRES_TEST_DATABASE_URL);
  }, 60000);
  afterEach(async () => {
    try {
      if (harness) await harness.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  const create = (name: string, parentId?: string, isActive = true) => createCategory(harness.db as any, { name, parentId, displayOrder: 0, isActive });
  it("preserves hierarchy, detach, Archive/Restore and serializes opposite reparenting", async () => {
    const db = harness.db as any, parent = await create("Cameras & Optics"), child = await create("Digital Cameras", parent.id);
    expect(child.parentId).toBe(parent.id); expect(child.isActive).toBe(true);
    await expect(updateCategory(db, parent.id, { parentId: child.id })).rejects.toThrow(/cycle/);
    await updateCategory(db, child.id, { parentId: null });
    const results = await Promise.allSettled([updateCategory(db, parent.id, { parentId: child.id }), updateCategory(db, child.id, { parentId: parent.id })]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect((await archiveCategory(db, child.id)).isActive).toBe(false);
    expect((await restoreCategory(db, child.id)).isActive).toBe(true);
    const empty = await create("Empty"); await deleteCategory(db, empty.id);
    await expect(getCategoryById(db, empty.id)).rejects.toThrow(/not found/);
  });
  it("blocks deletion for archived products and archived child categories", async () => {
    const db = harness.db as any, category = await create("With archived product"), parent = await create("With archived child");
    await harness.pool.query("INSERT INTO products(id,sku,title,slug,type,status,category_id,stock_quantity) VALUES('p','TEST-P','Synthetic','p','unique_item','archived',$1,0)", [category.id]);
    await create("Archived child", parent.id, false);
    await expect(deleteCategory(db, category.id)).rejects.toThrow(/linked products.*archived/);
    await expect(deleteCategory(db, parent.id)).rejects.toThrow(/child categories.*archived/);
    expect((await getCategoryById(db, category.id)).id).toBe(category.id);
  });
});
