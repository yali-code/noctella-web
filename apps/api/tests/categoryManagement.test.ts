import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createTestDb } from "./testDb";
import { categories } from "../src/db/schema";
import { createCategory, updateCategory, deleteCategory, getCategoryById, archiveCategory, restoreCategory } from "../src/services/categories";
import { BadRequestError, ConflictError, NotFoundError } from "../src/services/errors";
import { createProductWriteServiceContextForDb } from "../src/repositories/product-write/factory";
import { updateCategorySchema } from "../src/validation/category";

let db: ReturnType<typeof createTestDb>;
const create = (name: string, parentId?: string, isActive = true) => createCategory(db, { name, parentId, displayOrder: 0, isActive });
beforeEach(() => { delete process.env.DATABASE_DRIVER; db = createTestDb(); });

describe("category hierarchy and permanent deletion", () => {
  it("creates Cameras & Optics -> Digital Cameras and reparents an existing category", async () => {
    const cameras = await create("Cameras & Optics");
    const digital = await create("Digital Cameras", cameras.id);
    expect(digital.parentId).toBe(cameras.id);
    const existing = await create("Existing category");
    expect((await updateCategory(db, existing.id, { parentId: digital.id })).parentId).toBe(digital.id);
    expect((await updateCategory(db, existing.id, updateCategorySchema.parse({ parentId: null }))).parentId).toBeUndefined();
    expect((await getCategoryById(db, digital.id)).parentId).toBe(cameras.id);
  });
  it("rejects self-parenting and multi-level cycles without changing existing data", async () => {
    const a = await create("A"), b = await create("B", a.id), c = await create("C", b.id);
    await expect(updateCategory(db, a.id, { parentId: a.id })).rejects.toBeInstanceOf(BadRequestError);
    await expect(updateCategory(db, a.id, { parentId: c.id })).rejects.toThrow(/cycle/);
    expect((await getCategoryById(db, a.id)).parentId).toBeUndefined();
    expect((await getCategoryById(db, b.id)).parentId).toBe(a.id);
  });
  it("includes archived ancestors in cycle checks", async () => {
    const a = await create("Parent"), b = await create("Archived child", a.id, false);
    await expect(updateCategory(db, a.id, { parentId: b.id })).rejects.toThrow(/cycle/);
  });
  it("rejects nonexistent parents on create and update", async () => {
    const a = await create("A");
    await expect(create("Invalid", "missing")).rejects.toThrow(/does not exist/);
    await expect(updateCategory(db, a.id, { parentId: "missing" })).rejects.toThrow(/does not exist/);
    expect(await db.select().from(categories)).toHaveLength(1);
  });
  it("refuses a legacy cyclic ancestry but permits detaching to repair it", async () => {
    const a = await create("A"), b = await create("B", a.id);
    await db.update(categories).set({ parentId: b.id }).where(eq(categories.id, a.id));
    await expect(create("C", a.id)).rejects.toThrow(/cycle/);
    await updateCategory(db, a.id, { parentId: null });
    expect((await create("C", b.id)).parentId).toBe(b.id);
  });
  it.each([true, false])("deletes an empty category, active=%s", async isActive => {
    const parent = await create("Parent"), empty = await create("Empty", parent.id, isActive);
    await deleteCategory(db, empty.id);
    await expect(getCategoryById(db, empty.id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await getCategoryById(db, parent.id)).id).toBe(parent.id);
    await expect(deleteCategory(db, empty.id)).rejects.toBeInstanceOf(NotFoundError);
  });
  it.each(["draft", "archived"])("blocks deletion with a linked %s product and preserves both records", async status => {
    const category = await create("Products");
    db.run(sql`INSERT INTO products(id,sku,title,slug,type,status,category_id,stock_quantity) VALUES('p','TEST','Synthetic','p','unique_item',${status},${category.id},0)`);
    await expect(deleteCategory(db, category.id)).rejects.toThrow(/linked products \(including archived products\)/);
    expect((await getCategoryById(db, category.id)).id).toBe(category.id);
    expect(db.all(sql`SELECT category_id FROM products`)).toEqual([{ category_id: category.id }]);
  });
  it.each([true, false])("blocks deletion with a child category, active=%s", async active => {
    const parent = await create("Parent"), child = await create("Child", parent.id, active);
    await expect(deleteCategory(db, parent.id)).rejects.toBeInstanceOf(ConflictError);
    await expect(deleteCategory(db, parent.id)).rejects.toThrow(/child categories \(including archived categories\)/);
    expect((await getCategoryById(db, child.id)).parentId).toBe(parent.id);
  });
  it("reports both blockers and preserves Archive/Restore while linked", async () => {
    const parent = await create("Parent"); await create("Child", parent.id, false);
    db.run(sql`INSERT INTO products(id,sku,title,slug,type,status,category_id,stock_quantity) VALUES('p','TEST','Synthetic','p','unique_item','archived',${parent.id},0)`);
    await expect(deleteCategory(db, parent.id)).rejects.toThrow(/linked products.*and child categories/);
    expect((await archiveCategory(db, parent.id)).isActive).toBe(false);
    expect((await restoreCategory(db, parent.id)).isActive).toBe(true);
  });
  it("enforces checks for direct repository writes and simultaneous opposite reparenting", async () => {
    const a = await create("A"), b = await create("B");
    const repo = createProductWriteServiceContextForDb(db).repositories.categories;
    await expect(repo.update({ id: a.id, values: { parentId: a.id } })).rejects.toThrow(/cycle/);
    const results = await Promise.allSettled([repo.update({ id: a.id, values: { parentId: b.id } }), repo.update({ id: b.id, values: { parentId: a.id } })]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    await expect(repo.delete(b.id)).rejects.toThrow(/child categories/);
  });
});
