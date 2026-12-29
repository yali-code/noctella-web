import { describe, expect, it } from "vitest";
import { currentStockView } from "./currentStockView";

describe("current stock view", () => {
  it("lists only products with stock above zero, sorted by SKU, with totals", () => {
    const view = currentStockView({
      generatedAt: "2026-12-29T12:05:00.000Z",
      rows: [
        { id: "3", sku: "NOC-000003", title: "Sold camera", status: "archived", stockQuantity: 0 },
        { id: "2", sku: "NOC-000002", title: "Pen", status: "published", stockQuantity: 2 },
        { id: "1", sku: "Cam-dig-0001", title: "Camera", status: "draft", stockQuantity: 1 },
      ],
    });
    expect(view.rows).toEqual([["Cam-dig-0001", "Camera", "draft", "1"], ["NOC-000002", "Pen", "published", "2"]]);
    expect(view.summary).toEqual(["Products in stock: 2", "Units on hand: 3"]);
    expect(view.rangeLabel).toBe("Stock on hand at 29/12/2026, 14:05 GMT+2 - Europe/Sofia");
    expect(view.filename).toBe("noctella-current-stock-2026-12-29-1405.pdf");
  });
});
