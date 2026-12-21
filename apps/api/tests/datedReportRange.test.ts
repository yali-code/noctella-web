import {describe,it,expect} from "vitest";
import {resolveDatedReportRange} from "@noctella/shared";
describe("Europe/Sofia report calendar ranges",()=>{
 it("defaults to 30 local calendar days and supports 7/90 across midnight/year",()=>{
  const now=new Date("2026-12-01T22:30:00Z");
  expect(resolveDatedReportRange({},now)).toMatchObject({period:"Last30Days",startDate:"2026-11-03",endDate:"2026-12-02",timezone:"Europe/Sofia"});
  expect(resolveDatedReportRange({period:"Last7Days"},now)).toMatchObject({startDate:"2026-11-26",endDate:"2026-12-02"});
  expect(resolveDatedReportRange({period:"Last90Days"},new Date("2026-01-02T12:00Z"))).toMatchObject({startDate:"2025-10-05",endDate:"2026-01-02"});
 });
 it.each([["2026-03-29","2026-03-28T22:00:00.000Z","2026-03-29T21:00:00.000Z",23],["2026-10-25","2026-10-24T21:00:00.000Z","2026-10-25T22:00:00.000Z",25]])("uses inclusive Sofia date %s with DST-aware midnight bounds",(day,start,end,hours)=>{
  const r=resolveDatedReportRange({period:"Custom",dateFrom:day,dateTo:day});expect(r.startUtc).toBe(start);expect(r.endExclusiveUtc).toBe(end);expect((Date.parse(r.endExclusiveUtc)-Date.parse(r.startUtc))/3600000).toBe(hours);
 });
 it("refuses malformed, missing, reversed and unsupported dates",()=>{
  for(const q of [{period:"Other"},{period:["Last7Days"]},{period:"Custom"},{period:"Custom",dateFrom:"2026-02-30",dateTo:"2026-03-01"},{period:"Custom",dateFrom:"2026-03-02",dateTo:"2026-03-01"},{period:"Custom",dateFrom:"2026-01-01T00:00Z",dateTo:"2026-03-01"}])expect(()=>resolveDatedReportRange(q)).toThrow();
 });
});
