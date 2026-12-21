"use client";
import {useState} from "react";
import type {DatedReport} from "@noctella/shared";
import {datedReportView} from "@/lib/datedReportView";
import {datedReportPdfBytes} from "@/lib/datedReportPdf";
const PAGE_SIZE=50;
export default function DatedReportPanel({report}:{report:DatedReport}) {
  const [page,setPage]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const view=datedReportView(report),pages=Math.max(1,Math.ceil(view.rows.length/PAGE_SIZE));
  const download=async()=>{setBusy(true);setError("");try{
    const bytes=await datedReportPdfBytes(view),blob=new Blob([bytes as BlobPart],{type:"application/pdf"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=view.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{setError("PDF download failed. Please try again.");}finally{setBusy(false);}};
  return <section aria-label={view.title}>
    <h2>{view.title}</h2><p>{view.rangeLabel}</p><p>Loaded {report.generatedAt}; {view.rows.length} rows.</p>
    <button type="button" onClick={download} disabled={busy}>{busy?"Preparing PDF...":"Download PDF"}</button>
    {error?<p role="alert">{error}</p>:null}
    <ul aria-label={`${view.title} totals`}>{view.summary.map((text,i)=><li key={i}>{text}</li>)}</ul>
    {view.notes.map(note=><p key={note}>{note}</p>)}
    <div style={{overflowX:"auto"}}><table><thead><tr>{view.headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>
      {view.rows.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE).map((cells,i)=><tr key={report.rows[page*PAGE_SIZE+i].id}>{cells.map((cell,c)=><td key={c}>{cell}</td>)}</tr>)}
    </tbody></table></div>
    {!view.rows.length?<p>No records in the selected date range.</p>:null}
    <nav aria-label={`${view.title} pages`}><button type="button" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><span> Page {page+1} of {pages} </span><button type="button" disabled={page+1>=pages} onClick={()=>setPage(p=>p+1)}>Next</button></nav>
  </section>;
}
