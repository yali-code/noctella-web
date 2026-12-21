// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from "vitest";
import {render,screen,within,fireEvent,waitFor,cleanup} from "@testing-library/react";
import Page from "./page";
import DatedReportPanel from "../../components/reports/DatedReportPanel";
import {erpReportsApi} from "../../lib/erpReportsAnalyticsBridge";
import {datedReportFixture} from "../../test-utils/datedReportFixture";
import {datedReportView} from "../../lib/datedReportView";
import {datedReportPdfBytes} from "../../lib/datedReportPdf";
vi.mock("../../lib/datedReportPdf",()=>({datedReportPdfBytes:vi.fn(async()=>new Uint8Array([37,80,68,70]))}));
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.clearAllMocks();});
describe("Reports date filters and shared loaded snapshots",()=>{
 it("defaults to Last30, exposes 7/30/90/Custom and required inclusive Sofia inputs",async()=>{
  vi.spyOn(erpReportsApi,"report").mockImplementation(async kind=>datedReportFixture(kind as any,1));
  render(await Page({}));expect(screen.getByLabelText("Period")).toHaveValue("Last30Days");expect(screen.getAllByRole("option").map(o=>o.textContent)).toEqual(["Last 7 days","Last 30 days","Last 90 days","Custom"]);
  fireEvent.change(screen.getByLabelText("Period"),{target:{value:"Custom"}});expect(screen.getByLabelText("Start date")).toBeRequired();expect(screen.getByLabelText("End date")).toBeRequired();expect(screen.getByRole("form")).toHaveAttribute("method","get");
  expect(screen.getAllByText(/Dates are inclusive in Europe\/Sofia/)).toHaveLength(1);
 });
 it("uses identical explicit calendar bounds for Inventory and Sales and preserves legacy export links",async()=>{
  const spy=vi.spyOn(erpReportsApi,"report").mockImplementation(async kind=>datedReportFixture(kind as any,1));
  render(await Page({searchParams:{period:"Custom",dateFrom:"2026-03-29",dateTo:"2026-03-29"}}));
  expect(spy).toHaveBeenNthCalledWith(1,"stock-receipts",{period:"Custom",dateFrom:"2026-03-29",dateTo:"2026-03-29"});expect(spy).toHaveBeenNthCalledWith(2,"sales-activity",{period:"Custom",dateFrom:"2026-03-29",dateTo:"2026-03-29"});
  const hrefs=screen.getAllByRole("link").map(a=>a.getAttribute("href"));expect(hrefs).toContain("/api/erp/reports/inventory/export?format=csv");expect(hrefs).toContain("/api/erp/reports/inventory/export?format=json");expect(hrefs).toContain("/api/erp/reports/sales/export?format=csv");
  expect(screen.getAllByText(/2026-03-29 to 2026-03-29, inclusive/)).toHaveLength(2);
 });
 it("rejects invalid Custom inputs before data fetch and isolates report failures",async()=>{
  const spy=vi.spyOn(erpReportsApi,"report");render(await Page({searchParams:{period:"Custom",dateFrom:"bad",dateTo:"bad"}}));expect(screen.getByRole("alert")).toBeInTheDocument();expect(spy).not.toHaveBeenCalled();cleanup();
  spy.mockImplementation(async kind=>{if(kind==="stock-receipts")throw Error("unavailable");return datedReportFixture("sales-activity",1);});render(await Page({}));expect(screen.getByRole("region",{name:"Sales"})).toBeInTheDocument();expect(screen.getByRole("alert")).toHaveTextContent("Report unavailable");
 });
});
describe.each(["stock-receipts","sales-activity"] as const)("%s screen / PDF parity",kind=>{
 it("pages the screen but downloads the complete unchanged filtered snapshot",async()=>{
  const report=datedReportFixture(kind);const title=kind==="stock-receipts"?"Stock Receipts":"Sales";
  Object.defineProperty(URL,"createObjectURL",{configurable:true,value:vi.fn(()=>"blob:report")});Object.defineProperty(URL,"revokeObjectURL",{configurable:true,value:vi.fn()});vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
  render(<DatedReportPanel report={report}/>);const region=screen.getByRole("region",{name:title});expect(within(region).getAllByRole("row")).toHaveLength(51);
  fireEvent.click(within(region).getByRole("button",{name:"Next"}));fireEvent.click(within(region).getByRole("button",{name:"Next"}));expect(within(region).getAllByRole("row")).toHaveLength(6);expect(within(region).getByText("SKU-104")).toBeInTheDocument();expect(within(region).queryByText("SKU-000")).not.toBeInTheDocument();
  fireEvent.click(within(region).getByRole("button",{name:"Download PDF"}));await waitFor(()=>expect(datedReportPdfBytes).toHaveBeenCalledTimes(1));
  const view=vi.mocked(datedReportPdfBytes).mock.calls[0][0];expect(view).toEqual(datedReportView(report));expect(view.rows).toHaveLength(105);expect(view.rows[0]).toContain("SKU-000");expect(view.rows[104]).toContain("SKU-104");
  for(const line of view.summary)expect(within(region).getByText(line)).toBeInTheDocument();
 });
});
