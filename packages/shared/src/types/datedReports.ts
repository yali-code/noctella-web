export type DatedReportPeriod = "Last7Days" | "Last30Days" | "Last90Days" | "Custom";
export interface DatedReportRange {
  period: DatedReportPeriod; startDate: string; endDate: string;
  startUtc: string; endExclusiveUtc: string; timezone: "Europe/Sofia";
}
export interface DatedReportRow {
  id: string; date: string; sku: string | null; title: string;
  quantity: number; type: string; bucket: string;
  orderReference?: string; channel?: string; currency: string;
  amount: number | null; unitCostEur?: number | null;
}
export interface DatedReportTotal {
  bucket: string; currency: string; units: number; amount: number | null; partial: boolean;
}
export interface DatedReport {
  kind: "stock-receipts" | "sales-activity"; range: DatedReportRange; generatedAt: string;
  rows: DatedReportRow[]; distinctSkuCount: number; unknownSkuRows: number;
  totals: DatedReportTotal[]; notes: string[];
}

const sofia = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit",
});
const localDate = (at: Date) => {
  const p = Object.fromEntries(sofia.formatToParts(at).map(p => [p.type, p.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
function dateParts(value: unknown): number[] {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Use calendar dates YYYY-MM-DD");
  const [y,m,d] = value.split("-").map(Number);
  if (y < 1900 || y > 9998 || new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10) !== value) throw new Error("Invalid calendar date");
  return [y,m,d];
}
const nextDate = (value: string, delta: number) => {
  const [y,m,d] = dateParts(value);
  return new Date(Date.UTC(y,m-1,d+delta)).toISOString().slice(0,10);
};
/** Local midnight to UTC; resolves each boundary independently across Sofia DST changes. */
function midnight(value: string): string {
  const [y,m,d] = dateParts(value), wall = Date.UTC(y,m-1,d);
  const fmt = new Intl.DateTimeFormat("en-GB", {timeZone:"Europe/Sofia",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
  let guess = wall;
  for (let i=0;i<3;i++) {
    const p = Object.fromEntries(fmt.formatToParts(new Date(guess)).map(p=>[p.type,p.value]));
    const seen = Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
    guess += wall-seen;
  }
  return new Date(guess).toISOString();
}
export function resolveDatedReportRange(query: Record<string, unknown> = {}, now = new Date()): DatedReportRange {
  const period = query.period ?? "Last30Days";
  if (!["Last7Days","Last30Days","Last90Days","Custom"].includes(String(period)) || typeof period !== "string") throw new Error("Unsupported report period");
  let endDate = localDate(now), startDate: string;
  if (period === "Custom") {
    dateParts(query.dateFrom); dateParts(query.dateTo);
    startDate = query.dateFrom as string; endDate = query.dateTo as string;
  } else startDate = nextDate(endDate,-(period === "Last7Days" ? 6 : period === "Last90Days" ? 89 : 29));
  if (startDate > endDate) throw new Error("Start date must not follow end date");
  return {period:period as DatedReportPeriod,startDate,endDate,startUtc:midnight(startDate),endExclusiveUtc:midnight(nextDate(endDate,1)),timezone:"Europe/Sofia"};
}
