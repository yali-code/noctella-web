import type {DatedReport} from "@noctella/shared";
export interface DatedReportView {title:string;rangeLabel:string;summary:string[];headers:string[];rows:string[][];notes:string[];generatedAt:string;filename:string;}
export function datedReportView(report:DatedReport):DatedReportView {
  const inventory=report.kind==="stock-receipts";
  const fmt=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Sofia",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",timeZoneName:"shortOffset"});
  const amount=(v:number|null)=>v===null?"Not recorded":v.toFixed(2);
  const summary=[`${inventory?"Distinct received SKUs":"Distinct sold SKUs"}: ${report.distinctSkuCount}`,
    ...(inventory?[`Total units added: ${report.rows.reduce((s,r)=>s+r.quantity,0)}`]:[]),
    ...(report.unknownSkuRows?[`${report.unknownSkuRows} rows have unavailable SKU data; distinct SKU count covers known SKUs only.`]:[]),
    ...report.totals.map(t=>`${t.bucket} | ${t.currency} | Units: ${t.units} | ${amount(t.amount)}${t.partial?" (partial; unavailable values excluded)":""}`)];
  return {title:inventory?"Stock Receipts":"Sales",rangeLabel:`${report.range.startDate} to ${report.range.endDate}, inclusive - Europe/Sofia`,summary,
    headers:inventory?["Date/time (Sofia)","SKU","Product title","Quantity added","Movement type","Unit cost EUR","Recorded value EUR"]:["Date/time (Sofia)","Order reference","Channel","SKU","Product title","Quantity","Sales / line value","Currency","Status / type"],
    rows:report.rows.map(r=>inventory?[fmt.format(new Date(r.date)),r.sku??"Unavailable",r.title,String(r.quantity),r.type,amount(r.unitCostEur??null),amount(r.amount)]:[fmt.format(new Date(r.date)),r.orderReference??"",r.channel??"Internal",r.sku??"Unavailable",r.title,String(r.quantity),amount(r.amount),r.currency,r.type]),
    notes:report.notes,generatedAt:report.generatedAt,filename:`noctella-${report.kind}-${report.range.startDate}-${report.range.endDate}.pdf`};
}
