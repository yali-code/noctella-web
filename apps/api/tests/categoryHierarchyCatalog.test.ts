import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./testDb";
import { createPostgresTestDb, postgresTestConfigured, type PostgresTestDb } from "./postgresTestDb";
import * as sqlite from "../src/db/schema.sqlite";
import * as postgres from "../src/db/schema.postgres";
import { createProductReadServiceContextForDb } from "../src/repositories/product-read/factory";
import { getPublicCategoryBySlug, getPublicProductBySlug, listPublicCategories, listPublicProducts, listRelatedProducts } from "../src/services/publicCatalog";

for (const driver of ["sqlite", "postgres"] as const) {
  describe.skipIf(driver === "postgres" && !postgresTestConfigured)(`category hierarchy catalog parity: ${driver}`, () => {
    let db: any, schema: any, harness: PostgresTestDb | undefined;
    let context: ReturnType<typeof createProductReadServiceContextForDb>;
    beforeEach(async () => {
      if (driver === "postgres") { harness = await createPostgresTestDb(); db = harness.db; schema = postgres; }
      else { db = createTestDb(); schema = sqlite; }
      context = createProductReadServiceContextForDb(db, driver);
      const categories = [
        ["cameras", "Cameras & Optics", null, 0, true], ["digital", "Digital Cameras", "cameras", 1, true],
        ["compact", "Compact Cameras", "digital", 0, true], ["lenses", "Lenses", "cameras", 0, true], ["other", "Other", null, 1, true],
        ["inactive", "Inactive root", null, 0, false], ["hidden-child", "Hidden child", "inactive", 0, true],
        ["inactive-child", "Inactive child", "cameras", 0, false], ["hidden-grandchild", "Hidden grandchild", "inactive-child", 0, true],
        ["orphan", "Orphan", "missing", 0, true], ["cycle-a", "Cycle A", "cycle-b", 0, true], ["cycle-b", "Cycle B", "cycle-a", 0, true],
      ];
      await db.insert(schema.categories).values(categories.map(([id, name, parentId, displayOrder, active]) => ({ id, name, slug: id, parentId, displayOrder, isActive: driver === "postgres" ? Number(active) : active })));
      await db.insert(schema.collections).values({ id: "collection", name: "Collection", slug: "collection", isActive: driver === "postgres" ? 1 : true });
      const products = [
        ["root-product", "cameras", 10, "Root camera", "published", null, "collection"],
        ["digital-product", "digital", 20, "Target digital", "published"], ["compact-product", "compact", 30, "Target compact", "published", null, "collection"],
        ["lens-product", "lenses", 15, "Lens", "published"], ["other-product", "other", 40, "Other", "published"],
        ["draft", "digital", 1, "Draft", "draft"], ["reserved", "compact", 1, "Reserved", "reserved"],
        ["paused", "digital", 1, "Paused", "published", "2026-01-01T00:00:00Z"],
        ["inactive-product", "inactive-child", 1, "Inactive", "published"], ["hidden-product", "hidden-child", 1, "Hidden", "published"],
        ["hidden-grand-product", "hidden-grandchild", 1, "Hidden grandchild", "published"], ["orphan-product", "orphan", 1, "Orphan", "published"], ["cycle-product", "cycle-a", 1, "Cycle", "published"],
      ];
      await db.insert(schema.products).values(products.map(([id, categoryId, price, title, status, paused, collectionId]) => ({
        id, sku: id, slug: id, title, categoryId, collectionId: collectionId ?? null, type: "unique_item", status, stockQuantity: 1,
        priceEur: driver === "postgres" ? String(price) : price, salePausedAt: paused ? driver === "postgres" ? new Date(String(paused)) : paused : null,
      })));
    }, 60000);
    afterEach(async () => { if (harness) { await harness.close(); harness = undefined; } });
    const browse = (query: any = {}) => listPublicProducts(db, { page: 1, pageSize: 2, sort: "price_asc", categorySlug: "cameras", ...query }, context);

    it("exposes only valid active branches with direct children and complete breadcrumbs", async () => {
      const list = await listPublicCategories(db, context);
      expect(list.map(c => c.id)).toEqual(["cameras", "lenses", "digital", "compact", "other"]);
      expect(list.find(c => c.id === "digital")).toMatchObject({ parentId: "cameras", displayOrder: 1 });
      expect((await getPublicCategoryBySlug(db, "cameras", context)).children.map(c => c.id)).toEqual(["lenses", "digital"]);
      expect((await getPublicCategoryBySlug(db, "compact", context)).ancestors.map(c => c.id)).toEqual(["cameras", "digital"]);
      for (const slug of ["inactive", "hidden-child", "hidden-grandchild", "orphan", "cycle-a", "cycle-b", "missing"])
        await expect(getPublicCategoryBySlug(db, slug, context)).rejects.toThrow("Category not found");
    });
    it("paginates parent plus active-descendant products once, with matching counts and no category N+1", async () => {
      const categoryRead = vi.spyOn(context.repositories.categories, "listPublic"), byId = vi.spyOn(context.repositories.categories, "getById");
      const first = await browse(); expect(first.total).toBe(4); expect(first.items.map(p => p.id)).toEqual(["root-product", "lens-product"]);
      expect(categoryRead).toHaveBeenCalledTimes(1); expect(byId).not.toHaveBeenCalled();
      const second = await browse({ page: 2 }); expect(second.total).toBe(4); expect(second.items.map(p => p.id)).toEqual(["digital-product", "compact-product"]);
      expect(new Set([...first.items, ...second.items].map(p => p.id)).size).toBe(4);
      expect((await browse({ page: 3 })).items).toEqual([]);
      expect((await browse({ categorySlug: "digital" })).total).toBe(2);
      expect((await browse({ categorySlug: "compact" })).total).toBe(1);
    });
    it("does not fall back to unfiltered products for inactive, orphaned, cyclic or unknown slugs", async () => {
      for (const slug of ["inactive", "hidden-child", "hidden-grandchild", "orphan", "cycle-a", "missing"])
        expect(await browse({ categorySlug: slug })).toMatchObject({ items: [], total: 0 });
      const detail = await getPublicProductBySlug(db, "hidden-product", context);
      expect(detail.categorySlug).toBeUndefined(); expect(detail.categoryName).toBeUndefined();
    });
    it("preserves collection/search intersections, exact-category related semantics and category assignments", async () => {
      const before = await db.select({ id: schema.products.id, categoryId: schema.products.categoryId }).from(schema.products);
      expect((await browse({ search: "Target", pageSize: 20 })).items.map(p => p.id)).toEqual(["digital-product", "compact-product"]);
      expect((await browse({ collectionSlug: "collection", pageSize: 20 })).items.map(p => p.id)).toEqual(["root-product", "compact-product"]);
      expect((await browse({ categorySlug: undefined, collectionSlug: "collection", pageSize: 20 })).total).toBe(2);
      expect(await listRelatedProducts(db, "root-product", "cameras", 20, context)).toEqual([]);
      expect(await db.select({ id: schema.products.id, categoryId: schema.products.categoryId }).from(schema.products)).toEqual(before);
    });
  });
}
