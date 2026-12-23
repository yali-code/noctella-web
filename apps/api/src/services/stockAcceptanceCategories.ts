import type { DbClient } from "../db/client";
import * as sqliteSchema from "../db/schema.sqlite";
import * as postgresSchema from "../db/schema.postgres";
import { categorySkuEnabled, stockCategoryOptions } from "../repositories/product-write/categorySku";

/**
 * One source for Stock Acceptance category options: the Admin selector route and AI Intake
 * generation both use this, so both evaluate the complete hierarchy (including inactive
 * children) through the same canonical resolver the SKU allocator uses.
 */
export async function listStockAcceptanceCategoryOptions(db: DbClient, driver: string) {
  const schema = driver === "sqlite" ? sqliteSchema : postgresSchema;
  const enabled = categorySkuEnabled();
  const nodes = await (db as any).select().from(schema.categories);
  const codes = enabled ? await (db as any).select().from(schema.categorySkuCodes) : [];
  return stockCategoryOptions(nodes, codes, enabled);
}
