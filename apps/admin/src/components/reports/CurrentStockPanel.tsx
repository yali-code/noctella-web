"use client";
import { useState } from "react";
import { currentStockView, type InventoryExport } from "@/lib/currentStockView";
import type { DatedReportView } from "@/lib/datedReportView";
import { datedReportPdfBytes } from "@/lib/datedReportPdf";

/** Stock on hand right now: loaded only when the owner presses the button, then downloadable as PDF. */
export default function CurrentStockPanel({ exportJsonUrl }: { exportJsonUrl: string }) {
  const [view, setView] = useState<DatedReportView | null>(null);
  const [busy, setBusy] = useState<"load" | "pdf" | null>(null);
  const [error, setError] = useState("");

  const load = async () => {
    setBusy("load");
    setError("");
    try {
      const res = await fetch(exportJsonUrl, { cache: "no-store" });
      if (!res.ok) throw new Error();
      setView(currentStockView((await res.json()) as InventoryExport));
    } catch {
      setError("Current stock could not be loaded. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    if (!view) return;
    setBusy("pdf");
    setError("");
    try {
      const bytes = await datedReportPdfBytes(view);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = view.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("PDF download failed. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Current Stock">
      <h2>Current Stock</h2>
      <p>Stock on hand at the moment you press the button. Only products with stock above zero.</p>
      <button type="button" onClick={load} disabled={busy !== null}>{busy === "load" ? "Loading..." : view ? "Refresh current stock" : "Show current stock"}</button>{" "}
      {view ? <button type="button" onClick={download} disabled={busy !== null}>{busy === "pdf" ? "Preparing PDF..." : "Download PDF"}</button> : null}
      {error ? <p role="alert">{error}</p> : null}
      {view ? (
        <>
          <p>{view.rangeLabel}</p>
          <ul aria-label="Current Stock totals">{view.summary.map((text) => <li key={text}>{text}</li>)}</ul>
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead><tr>{view.headers.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>{view.rows.map((cells) => <tr key={cells[0]}>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {!view.rows.length ? <p>No products in stock.</p> : null}
          {view.notes.map((note) => <p key={note}>{note}</p>)}
        </>
      ) : null}
    </section>
  );
}
