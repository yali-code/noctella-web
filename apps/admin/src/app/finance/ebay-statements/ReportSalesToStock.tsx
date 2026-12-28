"use client";

import { useCallback, useEffect, useState } from "react";

type Status = "ready" | "needs_review" | "imported" | "not_in_erp";
interface ProductRef { id: string; sku: string; title: string }
interface Line {
  id: string; saleDate: string; orderNumber: string | null; title: string | null; customLabel: string | null; shipCountry: string | null;
  currency: string; itemSubtotal: number; shipping: number; subtotalEur: number; shippingEur: number; marketplaceFeeEur: number; adFeeEur: number;
  status: Status; reason: string | null; product: ProductRef | null; suggestions: ProductRef[];
}
interface SalesPreview { cutover: string; summary: { ready: number; needsReview: number; imported: number; notInErp: number; beforeCutover: number }; lines: Line[] }

const cell: React.CSSProperties = { padding: "5px 8px", borderBottom: "1px solid var(--noctella-antique-gold)", textAlign: "left", fontSize: 13, verticalAlign: "top" };
const STATUS: Record<Status, string> = { ready: "Ready", needs_review: "Needs review", imported: "Sold in stock", not_in_erp: "Not in ERP" };
const eur = (value: number) => value.toFixed(2);

/** Sales from saved eBay reports reduce stock only after the owner presses "Process ready sales". */
export default function ReportSalesToStock({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<SalesPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [showDone, setShowDone] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/erp/ebay-statements/sales");
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.error ?? "Report sales could not be loaded");
    setData(body as SalesPreview);
  }, []);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : "Report sales could not be loaded"));
  }, [load, refreshKey]);

  async function run(action: () => Promise<Response>, success: (body: any) => string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await action();
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "The request failed");
      setMessage(success(body));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The request failed");
    } finally {
      setBusy(false);
    }
  }

  const processReady = () => run(
    () => fetch("/api/erp/ebay-statements/sales/process", { method: "POST" }),
    (body: { imported: number; failed: Array<{ id: string; error: string }> }) =>
      `Processed: ${body.imported}${body.failed.length ? ` · Failed: ${body.failed.map((f) => `${f.id} (${f.error})`).join(", ")}` : ""}`,
  );
  const resolve = (line: Line, action: { type: "confirm"; productId: string } | { type: "not_in_erp" }) => run(
    () => fetch(`/api/erp/ebay-statements/sales/${encodeURIComponent(line.id)}/resolve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) }),
    () => (action.type === "confirm" ? `${line.orderNumber ?? line.id}: sold, stock reduced` : `${line.orderNumber ?? line.id}: marked as not in the ERP`),
  );

  if (!data) return error ? <p role="alert" style={{ color: "#c86a6a" }}>{error}</p> : null;
  const s = data.summary;
  const lines = data.lines.filter((line) => showDone || line.status === "ready" || line.status === "needs_review");
  return (
    <section>
      <h2>Sales to stock</h2>
      <p>Sales from saved reports on or after {data.cutover}. Each sale reduces stock once; processing again changes nothing. Refunds do not add stock back.</p>
      <p>Ready: {s.ready} · Needs review: {s.needsReview} · Sold in stock: {s.imported} · Not in ERP: {s.notInErp} · Before {data.cutover}: {s.beforeCutover}</p>
      <p>
        <button type="button" disabled={busy || s.ready === 0} onClick={processReady}>{busy ? "Working..." : `Process ready sales (${s.ready})`}</button>{" "}
        <label><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show finished sales</label>
      </p>
      {message && <p>{message}</p>}
      {error && <p role="alert" style={{ color: "#c86a6a" }}>{error}</p>}
      {lines.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse" }}>
            <thead><tr>{["Date", "Order", "Item", "eBay SKU", "Country", "Sale EUR", "Shipping EUR", "Fees EUR", "Ads EUR", "ERP product", "Status", "Action"].map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
            <tbody>
              {lines.map((line) => {
                const selected = choice[line.id] ?? line.product?.id ?? line.suggestions[0]?.id ?? "";
                const options = [...(line.product ? [line.product] : []), ...line.suggestions.filter((p) => p.id !== line.product?.id)];
                return (
                  <tr key={line.id}>
                    <td style={cell}>{line.saleDate}</td><td style={cell}>{line.orderNumber ?? "—"}</td><td style={cell}>{line.title ?? "—"}</td><td style={cell}>{line.customLabel ?? "—"}</td><td style={cell}>{line.shipCountry ?? "—"}</td>
                    <td style={cell}>{eur(line.subtotalEur)}</td><td style={cell}>{eur(line.shippingEur)}</td><td style={cell}>{eur(line.marketplaceFeeEur)}</td><td style={cell}>{eur(line.adFeeEur)}</td>
                    <td style={cell}>{line.product ? `${line.product.sku} · ${line.product.title}` : "—"}</td>
                    <td style={cell}>{STATUS[line.status]}{line.reason ? <><br /><small>{line.reason}</small></> : null}</td>
                    <td style={cell}>
                      {line.status === "needs_review" && (
                        <>
                          <select value={selected} onChange={(e) => setChoice({ ...choice, [line.id]: e.target.value })} disabled={busy}>
                            <option value="">Choose a product…</option>
                            {options.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.title}</option>)}
                          </select>
                          <input placeholder="or ERP SKU" style={{ width: 120 }} disabled={busy} onChange={(e) => setChoice({ ...choice, [line.id]: e.target.value.trim() })} />{" "}
                          <button type="button" disabled={busy || !selected} onClick={() => resolve(line, { type: "confirm", productId: selected })}>Confirm sale</button>{" "}
                          <button type="button" disabled={busy} onClick={() => resolve(line, { type: "not_in_erp" })}>Not in ERP</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
