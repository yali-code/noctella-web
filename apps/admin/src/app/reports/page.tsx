import {exportUrl,erpReportsApi} from "../../lib/erpReportsAnalyticsBridge";
import {resolveDatedReportRange,type DatedReport} from "@noctella/shared";
import DatedReportFilters from "../../components/reports/DatedReportFilters";
import DatedReportPanel from "../../components/reports/DatedReportPanel";
import CurrentStockPanel from "../../components/reports/CurrentStockPanel";
const reports=["inventory","purchasing","suppliers","sales","channels","finance","customers","returns-refunds","shipping","warehouse"];
export default async function Page({searchParams={}}:{searchParams?:Record<string,string|string[]|undefined>}){
  let range;
  try{range=resolveDatedReportRange(searchParams);}catch(e){return <main><h1>Reports</h1><p role="alert">{e instanceof Error?e.message:"Invalid report dates"}</p><a href="/reports">Reset dates</a></main>;}
  // Freeze both requests to the same calendar bounds, even if loading crosses Sofia midnight.
  const query={period:"Custom",dateFrom:range.startDate,dateTo:range.endDate};
  const results=await Promise.allSettled([erpReportsApi.report("stock-receipts",query),erpReportsApi.report("sales-activity",query)]);
  return <main><h1>Reports</h1>
    <CurrentStockPanel exportJsonUrl={exportUrl("inventory","json")}/>
    <DatedReportFilters key={`${range.period}/${range.startDate}/${range.endDate}`} period={range.period} startDate={range.startDate} endDate={range.endDate}/>
    {results.map((result,i)=>result.status==="fulfilled"?<DatedReportPanel key={`${i}/${range.startDate}/${range.endDate}/${result.value.generatedAt}`} report={result.value as DatedReport}/>:<section key={i}><h2>{i===0?"Stock Receipts":"Sales"}</h2><p role="alert">Report unavailable. Please retry.</p></section>)}
    <section><h2>Existing report exports</h2><p>Inventory CSV/JSON represent current stock at export time.</p><ul>{reports.map(r=><li key={r}><a href={`/reports/${r}`}>{r}</a> - <a href={exportUrl(r,"json")}>JSON</a> / <a href={exportUrl(r,"csv")}>CSV</a></li>)}</ul></section>
  </main>;
}
