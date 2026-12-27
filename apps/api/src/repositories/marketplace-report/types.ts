export type MarketplaceReportChannel = "ebay" | "etsy";
export type MarketplaceReportDecision = "imported" | "not_in_erp";
export type MarketplaceReportMatchMethod = "sku" | "listing" | "manual";

/** One marketplace transaction that has been decided: imported into the ERP, or marked as not in the ERP. */
export interface MarketplaceReportSaleRecord {
  id: string;
  channel: MarketplaceReportChannel;
  sourceRowId: string;
  saleDate: string;
  decision: MarketplaceReportDecision;
  currency: string;
  orderNumber: string | null;
  title: string | null;
  customLabel: string | null;
  listingId: string | null;
  productId: string | null;
  matchMethod: MarketplaceReportMatchMethod | null;
  internalOrderId: string | null;
  marketplaceOrderId: string | null;
  shipCountry: string | null;
  shipCity: string | null;
  itemSubtotal: number | null;
  shipping: number | null;
  fxRate: number | null;
  subtotalEur: number | null;
  shippingEur: number | null;
  marketplaceFeeEur: number | null;
  adFeeEur: number | null;
}

export interface MatchableProduct {
  id: string;
  sku: string;
  title: string;
  stockQuantity: number;
  status: string;
}

export interface MarketplaceReportRepository {
  listDecisions(channel: MarketplaceReportChannel): Promise<MarketplaceReportSaleRecord[]>;
  listProducts(): Promise<MatchableProduct[]>;
  /** Listing ID → product ID, from published listings and from sales imported earlier. */
  listListingLinks(channel: MarketplaceReportChannel): Promise<Map<string, string>>;
  /** Orders already created for report sales (sale id → order id), so an interrupted import can be finished. */
  listReportOrders(): Promise<Map<string, string>>;
  /** Records an imported sale. Safe to repeat; a decision that already exists is left unchanged. */
  recordImported(record: MarketplaceReportSaleRecord, rememberListing: boolean, now: string): Promise<void>;
  recordNotInErp(record: MarketplaceReportSaleRecord, now: string): Promise<void>;
}
