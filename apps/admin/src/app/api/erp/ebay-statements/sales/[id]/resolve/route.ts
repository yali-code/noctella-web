import { NextResponse } from "next/server";
import { postErpBackend } from "@/lib/server/erpServerClient";

/** JSON pass-through; the backend validates the action. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { id } = params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    const upstream = await postErpBackend(`/api/erp/ebay-statements/sales/${encodeURIComponent(id)}/resolve`, body);
    return new NextResponse(await upstream.text(), { status: upstream.status, headers: { "Content-Type": upstream.headers.get("content-type") ?? "application/json" } });
  } catch {
    return NextResponse.json({ error: "ERP backend is not configured" }, { status: 500 });
  }
}
