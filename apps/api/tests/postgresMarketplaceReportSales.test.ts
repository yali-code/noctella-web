import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMarketplaceReportRepository } from "../src/repositories/marketplace-report/factory";
import type { MarketplaceReportSaleRecord } from "../src/repositories/marketplace-report/types";
import { createPostgresTestDb, postgresTestConfigured, type PostgresTestDb } from "./postgresTestDb";

const sale = (overrides: Partial<MarketplaceReportSaleRecord> = {}): MarketplaceReportSaleRecord => ({
  id: "ebay:T1", channel: "ebay", sourceRowId: "order:T1", saleDate: "2026-11-10", decision: "imported", currency: "USD", orderNumber: "26-1", title: "Camera",
  customLabel: null, listingId: "ITEM1", productId: "p1", matchMethod: "manual", internalOrderId: "o1", marketplaceOrderId: null, shipCountry: "US", shipCity: "Austin",
  itemSubtotal: 100, shipping: 20, fxRate: 0.856312, subtotalEur: 85.63, shippingEur: 17.13, marketplaceFeeEur: 12.84, adFeeEur: 4.1, ...overrides,
});

describe.skipIf(!postgresTestConfigured)("marketplace report sales on PostgreSQL", () => {
  let h: PostgresTestDb;
  beforeAll(async () => { h = await createPostgresTestDb(); });
  afterAll(async () => { await h?.close(); });

  it("stores decisions once, returns numbers, and remembers confirmed listings", async () => {
    const repository = createMarketplaceReportRepository("postgres", h.db);
    await repository.recordImported(sale(), true, "2026-12-27T10:00:00.000Z");
    await repository.recordImported(sale({ title: "changed" }), true, "2026-12-27T11:00:00.000Z");
    await repository.recordNotInErp(sale({ id: "ebay:T2", decision: "not_in_erp", productId: null, internalOrderId: null, listingId: "ITEM2" }), "2026-12-27T10:00:00.000Z");
    const decisions = await repository.listDecisions("ebay");
    expect(decisions).toHaveLength(2);
    expect(decisions.find((row) => row.id === "ebay:T1")).toMatchObject({ title: "Camera", fxRate: 0.856312, subtotalEur: 85.63 });
    expect([...(await repository.listListingLinks("ebay")).entries()]).toEqual([["ITEM1", "p1"]]);
    expect((await repository.listReportOrders()).size).toBe(0);
  });
});
