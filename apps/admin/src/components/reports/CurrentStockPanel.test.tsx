// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import CurrentStockPanel from "./CurrentStockPanel";
import { datedReportPdfBytes } from "@/lib/datedReportPdf";
vi.mock("@/lib/datedReportPdf", () => ({ datedReportPdfBytes: vi.fn(async () => new Uint8Array([37, 80, 68, 70])) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("CurrentStockPanel", () => {
  it("loads stock only on request, shows on-hand products and downloads the same list as PDF", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ generatedAt: "2026-12-29T12:05:00.000Z", rows: [
      { id: "1", sku: "NOC-000001", title: "Camera", status: "published", stockQuantity: 1 },
      { id: "2", sku: "NOC-000002", title: "Sold pen", status: "archived", stockQuantity: 0 },
    ] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:x") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<CurrentStockPanel exportJsonUrl="/api/erp/reports/inventory/export?format=json" />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show current stock" }));
    expect(await screen.findByText("Products in stock: 1")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/erp/reports/inventory/export?format=json", { cache: "no-store" });
    expect(screen.getByText("NOC-000001")).toBeInTheDocument();
    expect(screen.queryByText("NOC-000002")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(datedReportPdfBytes).toHaveBeenCalledTimes(1));
    expect(vi.mocked(datedReportPdfBytes).mock.calls[0][0].rows).toEqual([["NOC-000001", "Camera", "published", "1"]]);
  });

  it("shows an error when the stock cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    render(<CurrentStockPanel exportJsonUrl="/x" />);
    fireEvent.click(screen.getByRole("button", { name: "Show current stock" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Current stock could not be loaded");
  });
});
