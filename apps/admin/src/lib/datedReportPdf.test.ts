import {describe,it,expect} from "vitest";
import {datedReportFixture} from "../test-utils/datedReportFixture";
import {datedReportView} from "./datedReportView";
import {datedReportDocument,datedReportPdfBytes} from "./datedReportPdf";
describe.each(["stock-receipts","sales-activity"] as const)("%s real PDF output",kind=>{
 it("renders all 105 rows across pages with the same range, headers and totals as the screen",async()=>{
  const view=datedReportView(datedReportFixture(kind));const doc=datedReportDocument(view);const table=(doc.content as any[]).find(x=>x.table).table;
  expect(table.headerRows).toBe(1);expect(table.body.slice(1)).toEqual(view.rows);expect(table.body).toHaveLength(106);expect((doc.content as any[]).some(x=>x.text===view.rangeLabel)).toBe(true);for(const line of view.summary)expect((doc.content as any[]).some(x=>x.text===line)).toBe(true);
  const bytes=await datedReportPdfBytes(view);const text=Buffer.from(bytes).toString("latin1");expect(text.startsWith("%PDF-")).toBe(true);expect((text.match(/\/Type \/Page\b/g)??[]).length).toBeGreaterThan(1);expect(bytes.length).toBeGreaterThan(10000);
 },30000);
 it("renders an explicit empty report PDF",async()=>{
  const view=datedReportView(datedReportFixture(kind,0));expect(view.rows).toHaveLength(0);const bytes=await datedReportPdfBytes(view);expect(Buffer.from(bytes).subarray(0,5).toString()).toBe("%PDF-");
 },30000);
});
describe("current stock PDF keeps the on-screen list intact",()=>{
 it("renders a real PDF and leaves the view rows as plain strings",async()=>{
  const {currentStockView}=await import("./currentStockView");
  const view=currentStockView({generatedAt:"2026-12-29T12:05:00.000Z",rows:[{id:"1",sku:"NOC-000001",title:"Camera",status:"draft",stockQuantity:1},{id:"2",sku:"NOC-000002",title:"Pen",status:"published",stockQuantity:1}]});
  const before=JSON.parse(JSON.stringify(view.rows));
  const bytes=await datedReportPdfBytes(view);expect(Buffer.from(bytes).subarray(0,5).toString()).toBe("%PDF-");
  expect(view.rows).toEqual(before);for(const row of view.rows)for(const cell of row)expect(typeof cell).toBe("string");
 },30000);
});
