import { and, eq, gt, sql, type SQL } from "drizzle-orm";
import { resolveDatedReportRange, type DatedReport, type DatedReportRange, type DatedReportRow, type DatedReportTotal } from "@noctella/shared";
import * as sqlite from "../db/schema.sqlite";
import * as postgres from "../db/schema.postgres";
import { BadRequestError } from "./errors";

function context() {
  const driver=process.env.DATABASE_DRIVER??"sqlite";
  if(!["sqlite","test-memory","postgres","supabase-postgres"].includes(driver)) throw new BadRequestError("Unsupported report database driver");
  return { schema: driver==="postgres"||driver==="supabase-postgres" ? postgres : sqlite, pg:driver==="postgres"||driver==="supabase-postgres" };
}
function bounds(column: any, range: DatedReportRange, pg: boolean): SQL {
  // SQLite accepts both CURRENT_TIMESTAMP (space/UTC) and ISO offsets; lexical comparison does not.
  return pg ? sql`${column} >= ${range.startUtc}::timestamptz AND ${column} < ${range.endExclusiveUtc}::timestamptz`
    : sql`julianday(${column}) >= julianday(${range.startUtc}) AND julianday(${column}) < julianday(${range.endExclusiveUtc})`;
}
function rangeFor(query: Record<string,unknown>,now:Date) {
  try {return resolveDatedReportRange(query,now);} catch(e) {throw new BadRequestError(e instanceof Error?e.message:"Invalid report dates");}
}
function date(value: string|Date): string {
  if(value instanceof Date)return value.toISOString();
  const normalized=value.replace(" ","T");
  return new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)?normalized:normalized+"Z").toISOString();
}
function money(value: unknown): number | null {
  if (value == null || !Number.isFinite(Number(value)) || Number(value) < 0) return null;
  const cents = Math.round(Number(value) * 100);
  return Number.isFinite(cents) ? cents / 100 : null;
}
function report(kind:DatedReport["kind"],range:DatedReportRange,rows:DatedReportRow[],notes:string[],now:Date):DatedReport {
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const groups=new Map<string,{bucket:string;currency:string;units:number;cents:number;known:number;missing:number}>();
  for(const row of rows){const key=JSON.stringify([row.bucket,row.currency]);let total=groups.get(key);if(!total){total={bucket:row.bucket,currency:row.currency,units:0,cents:0,known:0,missing:0};groups.set(key,total);}total.units+=row.quantity;if(row.amount===null)total.missing++;else{total.cents+=Math.round(row.amount*100);total.known++;}}
  const totals:DatedReportTotal[]=[...groups.values()].map(g=>({bucket:g.bucket,currency:g.currency,units:g.units,amount:g.known?g.cents/100:null,partial:g.missing>0}));
  const counted=kind==="stock-receipts"?rows:rows.filter(r=>r.bucket==="Sales");
  return {kind,range,generatedAt:now.toISOString(),rows,distinctSkuCount:new Set(counted.filter(r=>r.sku).map(r=>r.sku)).size,unknownSkuRows:counted.filter(r=>!r.sku).length,totals,notes};
}
export async function stockReceiptsReport(db:any,query:Record<string,unknown>={},now=new Date()):Promise<DatedReport>{
  const range=rangeFor(query,now),{schema:s,pg}=context(),m=s.stockMovements,p=s.products;
  const records=await db.select({id:m.id,date:m.createdAt,sku:p.sku,title:p.title,quantity:m.quantityDelta,type:m.type,cost:p.purchaseCost,currency:p.purchaseCurrency})
    .from(m).leftJoin(p,eq(p.id,m.productId)).where(and(gt(m.quantityDelta,0),bounds(m.createdAt,range,pg)));
  const labels:Record<string,string>={purchase_receipt:"Purchase receipt",return_in:"Return received",manual_adjustment:"Positive adjustment",sale_rollback:"Sale cancellation rollback"};
  const rows:DatedReportRow[]=records.map((r:any)=>{
    const cost=r.cost==null || !Number.isFinite(Number(r.cost)) || Number(r.cost)<0 || (r.currency && r.currency!=="EUR")?null:money(r.cost);
    return {id:r.id,date:date(r.date),sku:r.sku??null,title:r.title??"Product unavailable",quantity:Number(r.quantity),type:labels[r.type]??`Positive movement (${r.type})`,bucket:"Stock additions",currency:"EUR",unitCostEur:cost,amount:cost===null?null:Math.round(Math.round(cost*100)*Number(r.quantity))/100};
  });
  return report("stock-receipts",range,rows,["Positive stock movements include returns, positive adjustments and sale cancellation rollbacks, each labelled separately.","Values use current recorded product unit purchase costs in EUR, rounded to cents; they are not historical receipt-cost snapshots. Missing or unusable costs are excluded and totals are partial."],now);
}
export async function salesActivityReport(db:any,query:Record<string,unknown>={},now=new Date()):Promise<DatedReport>{
  const range=rangeFor(query,now),{schema:s,pg}=context(),o=s.orders,i=s.orderItems;
  const channel=sql<string>`COALESCE((SELECT channel FROM marketplace_orders WHERE internal_order_id=${o.id} ORDER BY imported_at, id LIMIT 1),'Internal')`;
  const reversed=sql<boolean>`EXISTS(SELECT 1 FROM sale_reversals WHERE order_id=${o.id} AND financials_reversed=${pg?true:1})`;
  const records=await db.select({id:i.id,date:o.createdAt,reference:o.orderNumber,status:o.status,sku:i.productSku,title:i.productTitle,quantity:i.quantity,amount:i.totalPrice,currency:i.currency,channel,reversed})
    .from(o).innerJoin(i,eq(i.orderId,o.id)).where(bounds(o.createdAt,range,pg));
  const rows:DatedReportRow[]=records.map((r:any)=>{
    const status=String(r.status).toLowerCase();
    const bucket=r.reversed?"Reversed sales":status==="cancelled"?"Cancellations":status==="refunded"?"Refunded orders":["completed","paid","shipped","delivered"].includes(status)?"Sales":"Pending / other orders";
    return {id:"sale:"+r.id,date:date(r.date),orderReference:r.reference,channel:r.channel,sku:r.sku??null,title:r.title,quantity:Number(r.quantity),type:bucket==="Sales"?r.status:`${bucket}: ${r.status}`,bucket,currency:r.currency||"Unspecified",amount:money(r.amount)};
  });
  const ri=s.returnItems,rr=s.returnRequests,returnedAt=sql`COALESCE(${ri.completedAt},${rr.completedAt})`;
  const returns=await db.select({id:ri.id,date:returnedAt,reference:o.orderNumber,status:rr.status,sku:i.productSku,title:i.productTitle,quantity:ri.quantityCompleted,soldQuantity:i.quantity,amount:i.totalPrice,currency:i.currency,channel})
    .from(ri).innerJoin(rr,eq(rr.id,ri.returnRequestId)).innerJoin(i,eq(i.id,ri.orderItemId)).innerJoin(o,eq(o.id,i.orderId))
    .where(and(gt(ri.quantityCompleted,0),bounds(returnedAt,range,pg)));
  for(const r of returns){const original=money(r.amount);rows.push({id:"return:"+r.id,date:date(r.date as string|Date),orderReference:r.reference,channel:r.channel,sku:r.sku??null,title:r.title,quantity:Number(r.quantity),type:`Return completed (${r.status})`,bucket:"Returns (original line value)",currency:r.currency||"Unspecified",amount:original===null||Number(r.soldQuantity)<=0?null:Math.round(original*100*Number(r.quantity)/Number(r.soldQuantity))/100});}
  return report("sales-activity",range,rows,["Sales use the ERP sale date (order creation), with paid, shipped, delivered and completed statuses counted as sales. Other statuses and financial reversals remain separate; statuses reflect the current record.","Amounts are order-line values in the recorded line currency, excluding shipping and order-level tax adjustments. No currency conversion is applied.","Completed returns use their completion date and original proportional order-line value, not refund payout. Returns and cancellations are shown separately and are not deducted from gross sales."],now);
}
