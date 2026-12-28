import { and, eq, like } from "drizzle-orm";
import * as sqliteSchema from "../../db/schema.sqlite";
import * as postgresSchema from "../../db/schema.postgres";
import { photoTimestampValues } from "../photoTimestamps";
import type { MarketplaceReportRepository, MarketplaceReportSaleRecord } from "./types";

const MONEY = ["itemSubtotal", "shipping", "fxRate", "subtotalEur", "shippingEur", "marketplaceFeeEur", "adFeeEur"] as const;
/** Idempotency key prefix of internal orders created for report sales. */
export const REPORT_ORDER_PREFIX = "marketplace-report:";

function createDrizzleMarketplaceReportRepository(db: any, schema: typeof sqliteSchema | typeof postgresSchema, driver: "sqlite" | "postgres"): MarketplaceReportRepository {
  const sales = schema.marketplaceReportSales as any;
  const listings = schema.externalListings as any, products = schema.products as any, internalOrders = schema.orders as any;
  const pg = driver === "postgres";
  const saleValues = (record: MarketplaceReportSaleRecord, now: string) => {
    const copy: Record<string, unknown> = { ...record, createdAt: now, updatedAt: now };
    if (pg) for (const key of MONEY) if (copy[key] != null) copy[key] = String(copy[key]);
    return photoTimestampValues(copy, ["createdAt", "updatedAt"], pg);
  };
  const decoded = (row: any): MarketplaceReportSaleRecord => {
    const { createdAt: _c, updatedAt: _u, ...rest } = row;
    for (const key of MONEY) if (rest[key] != null) rest[key] = Number(rest[key]);
    return rest;
  };
  return {
    async listDecisions(channel) {
      return ((await db.select().from(sales).where(eq(sales.channel, channel))) as any[]).map(decoded);
    },
    async listProducts() {
      return ((await db.select({ id: products.id, sku: products.sku, title: products.title, stockQuantity: products.stockQuantity, status: products.status }).from(products)) as any[])
        .map((row) => ({ ...row, stockQuantity: Number(row.stockQuantity ?? 0) }));
    },
    async listListingLinks(channel) {
      const published = (await db.select({ productId: listings.productId, externalListingId: listings.externalListingId }).from(listings).where(eq(listings.channel, channel))) as any[];
      const confirmed = (await db.select({ productId: sales.productId, externalListingId: sales.listingId }).from(sales).where(and(eq(sales.channel, channel), eq(sales.decision, "imported")))) as any[];
      return new Map([...published, ...confirmed].filter((row) => row.externalListingId && row.productId).map((row) => [String(row.externalListingId), String(row.productId)]));
    },
    async listReportOrders() {
      const rows = (await db.select({ id: internalOrders.id, key: internalOrders.orderDraftId }).from(internalOrders).where(like(internalOrders.orderDraftId, `${REPORT_ORDER_PREFIX}%`))) as any[];
      return new Map(rows.map((row) => [String(row.key).slice(REPORT_ORDER_PREFIX.length), String(row.id)]));
    },
    async recordImported(record, _rememberListing, now) {
      // The sale row is the idempotency record; its listing ID is what later sales of the same listing match on.
      if ((await db.select().from(sales).where(eq(sales.id, record.id))).length) return;
      await db.insert(sales).values(saleValues(record, now));
    },
    async recordNotInErp(record, now) {
      if ((await db.select().from(sales).where(eq(sales.id, record.id))).length) return;
      await db.insert(sales).values(saleValues(record, now));
    },
  };
}

export function createMarketplaceReportRepository(driver: string, db: any): MarketplaceReportRepository {
  if (driver === "sqlite" || driver === "test-memory") return createDrizzleMarketplaceReportRepository(db, sqliteSchema, "sqlite");
  if (driver === "postgres" || driver === "supabase-postgres") return createDrizzleMarketplaceReportRepository(db, postgresSchema, "postgres");
  throw new Error(`Unsupported marketplace report repository driver: ${driver}`);
}
