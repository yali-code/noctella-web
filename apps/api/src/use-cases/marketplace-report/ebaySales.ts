import { BadRequestError, ConflictError, NotFoundError } from "../../services/errors";
import type { EbayStatementRowRecord } from "../../repositories/ebay-statement/types";
import { REPORT_ORDER_PREFIX } from "../../repositories/marketplace-report/factory";
import type { MarketplaceReportMatchMethod, MarketplaceReportRepository, MarketplaceReportSaleRecord, MatchableProduct } from "../../repositories/marketplace-report/types";

/** Sales before this date were handled before the ERP took over stock; they never move stock. */
export const MARKETPLACE_SALES_CUTOVER = "2026-11-01";

export type ReportSaleStatus = "ready" | "needs_review" | "imported" | "not_in_erp" | "before_cutover";

export interface ReportSaleLine {
  id: string;
  sourceRowId: string;
  saleDate: string;
  orderNumber: string | null;
  title: string | null;
  customLabel: string | null;
  listingId: string | null;
  shipCountry: string | null;
  shipCity: string | null;
  currency: string;
  itemSubtotal: number;
  shipping: number;
  fxRate: number | null;
  subtotalEur: number;
  shippingEur: number;
  marketplaceFeeEur: number;
  adFeeEur: number;
  status: ReportSaleStatus;
  reason: string | null;
  product: { id: string; sku: string; title: string } | null;
  matchMethod: MarketplaceReportMatchMethod | null;
  suggestions: Array<{ id: string; sku: string; title: string }>;
}

export interface ReportOrderPort {
  /** Creates the sale through the canonical order use case; repeating the same key returns the same order. */
  createOrder(input: { idempotencyKey: string; paymentReference: string; country: string; city: string; notes: string; productId: string; unitPriceEur: number; shippingAmountEur: number }): Promise<{ id: string }>;
}

const money = (value: number) => Math.round(value * 100) / 100;
const lineId = (row: EbayStatementRowRecord) => `ebay:${row.transactionId ?? row.id}`;
const words = (text: string) => new Set(text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((word) => word.length > 2));

/** A Custom label may carry a display prefix ("DEC · NOC-000119") or a short NOC form ("NOC-0002"); any piece equal to a product SKU counts. */
export function skuCandidates(label: string | null): string[] {
  if (!label) return [];
  const pieces = new Set<string>([label.trim()]);
  for (const piece of label.split(/[·|]/)) if (piece.trim()) pieces.add(piece.trim());
  // Old SKUs are NOC- plus six digits; a shorter form on the listing ("NOC-0002", "NOC 2") means the same SKU.
  for (const match of label.matchAll(/\bNOC[\s-]*(\d{1,6})(?!\d)/gi)) pieces.add(`NOC-${match[1].padStart(6, "0")}`);
  return [...pieces].map((piece) => piece.toUpperCase());
}

function suggest(title: string | null, products: MatchableProduct[]) {
  if (!title) return [];
  const target = words(title);
  return products
    .filter((product) => product.stockQuantity > 0 && product.status !== "archived")
    .map((product) => { const own = words(product.title); let shared = 0; for (const word of own) if (target.has(word)) shared += 1; return { product, score: shared / Math.max(1, Math.min(own.size, target.size)) }; })
    .filter((entry) => entry.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ product }) => ({ id: product.id, sku: product.sku, title: product.title }));
}

/** Pure planning: what each eBay sale in the stored reports would do. Nothing is written. */
export function planEbayReportSales(rows: EbayStatementRowRecord[], products: MatchableProduct[], listingLinks: Map<string, string>, decisions: MarketplaceReportSaleRecord[], reportOrders: Map<string, string> = new Map()): ReportSaleLine[] {
  const bySku = new Map(products.map((product) => [product.sku.toUpperCase(), product]));
  const byId = new Map(products.map((product) => [product.id, product]));
  const decided = new Map(decisions.map((decision) => [decision.id, decision]));
  const sales = rows.filter((row) => row.rowType === "Order");
  const linesPerOrder = new Map<string, number>();
  for (const row of sales) if (row.orderNumber) linesPerOrder.set(row.orderNumber, (linesPerOrder.get(row.orderNumber) ?? 0) + 1);
  const adFeesEur = new Map<string, number>();
  for (const row of rows) if (row.rowType === "Other fee" && row.orderNumber) adFeesEur.set(row.orderNumber, (adFeesEur.get(row.orderNumber) ?? 0) - row.netEur);

  return sales.map((row): ReportSaleLine => {
    const rate = row.exchangeRate ?? null;
    const eur = (value: number) => money(value * (rate ?? 0));
    const base = {
      id: lineId(row), sourceRowId: row.id, saleDate: row.transactionDate, orderNumber: row.orderNumber, title: row.title, customLabel: row.customLabel,
      listingId: row.itemId, shipCountry: row.shipCountry, shipCity: row.shipCity, currency: "USD", itemSubtotal: row.itemSubtotalUsd, shipping: row.shippingUsd,
      fxRate: rate, subtotalEur: eur(row.itemSubtotalUsd), shippingEur: eur(row.shippingUsd), marketplaceFeeEur: eur(row.feesUsd),
      adFeeEur: row.orderNumber ? money((adFeesEur.get(row.orderNumber) ?? 0) / (linesPerOrder.get(row.orderNumber) ?? 1)) : 0,
      reason: null as string | null, product: null as ReportSaleLine["product"], matchMethod: null as MarketplaceReportMatchMethod | null, suggestions: [] as ReportSaleLine["suggestions"],
    };
    const decision = decided.get(base.id);
    if (decision) {
      const product = decision.productId ? byId.get(decision.productId) : undefined;
      return { ...base, status: decision.decision, matchMethod: decision.matchMethod, product: product ? { id: product.id, sku: product.sku, title: product.title } : null };
    }
    if (row.transactionDate < MARKETPLACE_SALES_CUTOVER) return { ...base, status: "before_cutover" };
    // The order was created but its record was not saved: finishing it repeats the same idempotent order, no new stock movement.
    const pendingProduct = reportOrders.has(base.id) ? products.find((candidate) => skuCandidates(row.customLabel).includes(candidate.sku.toUpperCase())) : undefined;
    if (pendingProduct) return { ...base, status: "ready", reason: "Finishing an interrupted import", product: { id: pendingProduct.id, sku: pendingProduct.sku, title: pendingProduct.title }, matchMethod: "sku" };
    let product: MatchableProduct | undefined; let method: MarketplaceReportMatchMethod | null = null;
    for (const candidate of skuCandidates(row.customLabel)) { product = bySku.get(candidate); if (product) { method = "sku"; break; } }
    if (!product && row.itemId && listingLinks.has(row.itemId)) { product = byId.get(listingLinks.get(row.itemId)!); if (product) method = "listing"; }
    const review = (reason: string) => ({ ...base, status: "needs_review" as const, reason, product: product ? { id: product.id, sku: product.sku, title: product.title } : null, matchMethod: method, suggestions: suggest(row.title, products) });
    if (row.quantity !== 1) return review(row.quantity == null ? "Quantity unknown: save this report again" : `Quantity ${row.quantity}: check manually`);
    if (!rate) return review("Exchange rate missing");
    if (!product) return review(row.customLabel ? `No product with SKU ${row.customLabel}` : "No SKU on the eBay listing");
    if (product.status === "archived") return review(`${product.sku} is archived`);
    if (product.stockQuantity < 1) return review(`${product.sku} has no stock`);
    return { ...base, status: "ready", product: { id: product.id, sku: product.sku, title: product.title }, matchMethod: method };
  }).sort((a, b) => b.saleDate.localeCompare(a.saleDate));
}

function record(line: ReportSaleLine, decision: MarketplaceReportSaleRecord["decision"], productId: string | null, matchMethod: MarketplaceReportMatchMethod | null, internalOrderId: string | null): MarketplaceReportSaleRecord {
  return {
    id: line.id, channel: "ebay", sourceRowId: line.sourceRowId, saleDate: line.saleDate, decision, currency: line.currency, orderNumber: line.orderNumber, title: line.title,
    customLabel: line.customLabel, listingId: line.listingId, productId, matchMethod, internalOrderId, marketplaceOrderId: null,
    shipCountry: line.shipCountry, shipCity: line.shipCity, itemSubtotal: line.itemSubtotal, shipping: line.shipping, fxRate: line.fxRate, subtotalEur: line.subtotalEur,
    shippingEur: line.shippingEur, marketplaceFeeEur: line.marketplaceFeeEur, adFeeEur: line.adFeeEur,
  };
}

async function importLine(repository: MarketplaceReportRepository, orders: ReportOrderPort, line: ReportSaleLine, productId: string, matchMethod: MarketplaceReportMatchMethod, now: string) {
  const order = await orders.createOrder({
    idempotencyKey: `${REPORT_ORDER_PREFIX}${line.id}`, paymentReference: line.id, country: line.shipCountry ?? "", city: line.shipCity ?? "",
    notes: `eBay order ${line.orderNumber ?? ""} (${line.currency} ${line.itemSubtotal} + ${line.shipping} shipping, rate ${line.fxRate})`, productId,
    unitPriceEur: line.subtotalEur, shippingAmountEur: line.shippingEur,
  });
  await repository.recordImported(record(line, "imported", productId, matchMethod, order.id), matchMethod === "manual", now);
}

export interface EbayReportSalesDeps { repository: MarketplaceReportRepository; orders: ReportOrderPort; listStatementRows(): Promise<EbayStatementRowRecord[]> }

async function plan(deps: EbayReportSalesDeps) {
  const [rows, products, links, decisions, reportOrders] = await Promise.all([deps.listStatementRows(), deps.repository.listProducts(), deps.repository.listListingLinks("ebay"), deps.repository.listDecisions("ebay"), deps.repository.listReportOrders()]);
  return planEbayReportSales(rows, products, links, decisions, reportOrders);
}

function summary(lines: ReportSaleLine[]) {
  const count = (status: ReportSaleStatus) => lines.filter((line) => line.status === status).length;
  return { ready: count("ready"), needsReview: count("needs_review"), imported: count("imported"), notInErp: count("not_in_erp"), beforeCutover: count("before_cutover") };
}

export async function previewEbayReportSalesUseCase(deps: EbayReportSalesDeps) {
  const lines = await plan(deps);
  return { cutover: MARKETPLACE_SALES_CUTOVER, summary: summary(lines), lines: lines.filter((line) => line.status !== "before_cutover") };
}

/** Imports every ready sale. One failure stops nothing else; each line is retried safely on the next run. */
export async function processEbayReportSalesUseCase(deps: EbayReportSalesDeps, now = () => new Date().toISOString()) {
  const lines = (await plan(deps)).filter((line) => line.status === "ready");
  const failed: Array<{ id: string; error: string }> = [];
  let imported = 0;
  for (const line of lines) {
    try { await importLine(deps.repository, deps.orders, line, line.product!.id, line.matchMethod!, now()); imported += 1; }
    catch (error) { failed.push({ id: line.id, error: error instanceof Error ? error.message : "Import failed" }); }
  }
  return { imported, failed };
}

/** The owner's decision for a sale in review: import it against a chosen product, or mark it as not in the ERP. */
export async function resolveEbayReportSaleUseCase(deps: EbayReportSalesDeps, id: string, action: { type: "confirm"; productId: string } | { type: "not_in_erp" }, now = () => new Date().toISOString()) {
  const line = (await plan(deps)).find((candidate) => candidate.id === id);
  if (!line) throw new NotFoundError("Marketplace sale not found");
  if (line.status !== "needs_review" && line.status !== "ready") throw new ConflictError("This marketplace sale is already decided or before the cut-over date");
  if (action.type === "not_in_erp") { await deps.repository.recordNotInErp(record(line, "not_in_erp", null, null, null), now()); return { id, status: "not_in_erp" as const }; }
  if (line.reason?.startsWith("Quantity") || line.reason === "Exchange rate missing") throw new BadRequestError(`${line.reason}; this sale cannot be imported automatically`);
  // The owner may type the ERP SKU instead of the product ID.
  const wanted = action.productId.trim();
  const product = (await deps.repository.listProducts()).find((candidate) => candidate.id === wanted || candidate.sku.toUpperCase() === wanted.toUpperCase());
  if (!product) throw new NotFoundError("Product not found");
  // An order already created for this sale (interrupted import) is reused, so its stock movement is not repeated.
  const interrupted = (await deps.repository.listReportOrders()).has(id);
  if (!interrupted && (product.status === "archived" || product.stockQuantity < 1)) throw new BadRequestError(`${product.sku} has no stock to sell`);
  await importLine(deps.repository, deps.orders, line, product.id, line.matchMethod === "sku" && line.product?.id === product.id ? "sku" : "manual", now());
  return { id, status: "imported" as const };
}
