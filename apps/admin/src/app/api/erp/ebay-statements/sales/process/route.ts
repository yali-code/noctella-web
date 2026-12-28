import { NextResponse } from "next/server";
import { postErpBackend } from "@/lib/server/erpServerClient";

/** Processes the ready report sales; matching and stock rules stay in the backend. */
export async function POST() {
  try {
    const upstream = await postErpBackend("/api/erp/ebay-statements/sales/process", {});
    return new NextResponse(await upstream.text(), { status: upstream.status, headers: { "Content-Type": upstream.headers.get("content-type") ?? "application/json" } });
  } catch {
    return NextResponse.json({ error: "ERP backend is not configured" }, { status: 500 });
  }
}
