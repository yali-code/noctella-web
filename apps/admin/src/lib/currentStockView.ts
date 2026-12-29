import type { DatedReportView } from "./datedReportView";

/** One product row of the inventory export (current stock at export time). */
export interface InventoryExportRow { id: string; sku: string; title: string; status: string; stockQuantity: number }
export interface InventoryExport { generatedAt: string; rows: InventoryExportRow[] }

/**
 * Stock on hand at the moment the report is generated: only products with stock above zero.
 * Built from the inventory export, so it uses the same stock figures as the Stock page.
 */
export function currentStockView(report: InventoryExport): DatedReportView {
  const onHand = report.rows.filter((row) => Number(row.stockQuantity) > 0).sort((a, b) => a.sku.localeCompare(b.sku));
  const at = new Date(report.generatedAt);
  const sofia = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" }).format(at);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).map((p) => [p.type, p.value]));
  return {
    title: "Current Stock",
    rangeLabel: `Stock on hand at ${sofia} - Europe/Sofia`,
    summary: [`Products in stock: ${onHand.length}`, `Units on hand: ${onHand.reduce((sum, row) => sum + Number(row.stockQuantity), 0)}`],
    headers: ["SKU", "Product title", "Status", "Quantity on hand"],
    rows: onHand.map((row) => [row.sku, row.title, row.status, String(row.stockQuantity)]),
    notes: ["Only products with stock above zero are listed. Sold, archived and zero-stock products are excluded."],
    generatedAt: report.generatedAt,
    filename: `noctella-current-stock-${parts.year}-${parts.month}-${parts.day}-${parts.hour}${parts.minute}.pdf`,
  };
}
