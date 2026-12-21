"use client";
import {useState} from "react";
import type {DatedReportPeriod} from "@noctella/shared";
export default function DatedReportFilters({period,startDate,endDate}:{period:DatedReportPeriod;startDate:string;endDate:string}) {
  const [selected,setSelected]=useState(period);
  return <form action="/reports" method="get" aria-label="Report date filters">
    <label>Period <select name="period" value={selected} onChange={e=>setSelected(e.target.value as DatedReportPeriod)}>
      <option value="Last7Days">Last 7 days</option><option value="Last30Days">Last 30 days</option><option value="Last90Days">Last 90 days</option><option value="Custom">Custom</option>
    </select></label>{selected==="Custom"?<>
      <label>Start date <input type="date" name="dateFrom" defaultValue={startDate} required /></label>
      <label>End date <input type="date" name="dateTo" defaultValue={endDate} required /></label>
    </>:null} <button type="submit">Apply dates</button><p>Dates are inclusive in Europe/Sofia. Apply changes to refresh both reports.</p>
  </form>;
}
