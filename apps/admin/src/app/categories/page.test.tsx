// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CategoriesPage from "./page";
import { api, ApiError } from "@/lib/api";
import type { Category } from "@/lib/types";

vi.mock("@/lib/api", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/api")>(), api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
const category = (id: string, name: string, parentId?: string, isActive = true): Category => ({ id, name, slug: id, parentId, isActive, displayOrder: 0, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
let records: Category[];
const row = (name: string) => screen.getAllByRole("row").find(row => row.querySelector("td")?.textContent === name)!;
async function load() { render(<CategoriesPage />); await waitFor(() => expect(screen.getByRole("button", { name: "Create Category" })).toBeEnabled()); }
beforeEach(() => {
  vi.clearAllMocks();
  records = [category("cameras", "Cameras & Optics"), category("digital", "Digital Cameras", "cameras"), category("empty", "Empty category")];
  vi.mocked(api.get).mockImplementation(async path => {
    const page = Number(new URL(String(path), "http://test.invalid").searchParams.get("page") ?? 1);
    return { items: records.slice((page - 1) * 100, page * 100), total: records.length, page, pageSize: 100 } as any;
  });
  vi.mocked(api.post).mockImplementation(async (path, body: any) => {
    if (path.endsWith("/archive") || path.endsWith("/restore")) records = records.map(c => path.includes(c.id) ? { ...c, isActive: path.endsWith("/restore") } : c);
    else records.push(category("new-category", body.name, body.parentId ?? undefined));
    return {} as any;
  });
  vi.mocked(api.put).mockImplementation(async (path, body: any) => { records = records.map(c => path.endsWith(c.id) ? { ...c, ...body, parentId: body.parentId ?? undefined } : c); return {} as any; });
  vi.mocked(api.delete).mockImplementation(async path => { records = records.filter(c => !path.endsWith(c.id)); return undefined as any; });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("category management screen", () => {
  it("shows named parent options and None, with Cameras & Optics -> Digital Cameras ancestry", async () => {
    await load();
    const select = screen.getByRole("combobox", { name: "Parent Category" });
    expect(within(select).getByRole("option", { name: "None (top-level)" })).toHaveValue("");
    expect(within(select).getByRole("option", { name: "Cameras & Optics → Digital Cameras" })).toHaveValue("digital");
    expect(screen.queryByLabelText(/Parent Category ID/)).not.toBeInTheDocument();
  });
  it("opens Add subcategory with Cameras & Optics preselected and creates a named child", async () => {
    records = [category("cameras", "Cameras & Optics")];
    await load(); fireEvent.click(within(row("Cameras & Optics")).getByRole("button", { name: "Add subcategory" }));
    expect(screen.getByLabelText("Parent Category")).toHaveValue("cameras");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Digital Cameras" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Category" }));
    await waitFor(() => expect(screen.getByText("Digital Cameras", { selector: "td" })).toBeInTheDocument());
    expect(api.post).toHaveBeenCalledWith("/api/categories", expect.objectContaining({ name: "Digital Cameras", parentId: "cameras" }));
    expect(within(row("Digital Cameras")).getByText("Cameras & Optics")).toBeInTheDocument();
  });
  it("reparents an existing category and explicitly clears its parent with None", async () => {
    await load();fireEvent.click(within(row("Empty category")).getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Parent Category"), { target: { value: "digital" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/api/categories/empty", expect.objectContaining({ parentId: "digital" })));
    await waitFor(() => expect(screen.getByRole("button", { name: "Create Category" })).toBeEnabled());
    fireEvent.click(within(row("Empty category")).getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Parent Category")).toHaveValue("digital");
    fireEvent.change(screen.getByLabelText("Parent Category"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(api.put).toHaveBeenLastCalledWith("/api/categories/empty", expect.objectContaining({ parentId: null })));
  });
  it("excludes self and every descendant, including archived descendants, when editing", async () => {
    records.push(category("compact", "Compact", "digital", false));await load();
    fireEvent.click(within(row("Cameras & Optics")).getByRole("button", { name: "Edit" }));
    const options = within(screen.getByLabelText("Parent Category")).getAllByRole("option");
    expect(options.map(o => (o as HTMLOptionElement).value)).toEqual(["", "empty"]);
  });
  it("loads all category pages, including archived parent choices beyond the first 100", async () => {
    records = Array.from({ length: 101 }, (_, n) => category("c" + n, "Category " + n, undefined, n !== 100));await load();
    expect(api.get).toHaveBeenCalledWith("/api/categories?pageSize=100&includeInactive=true&page=2");
    expect(within(screen.getByLabelText("Parent Category")).getByRole("option", { name: "Category 100 (archived)" })).toHaveValue("c100");
  }, 15000);
  it("requires confirmation and removes an empty category after successful deletion", async () => {
    await load();vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(within(row("Empty category")).getByRole("button", { name: "Delete" }));expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(within(row("Empty category")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("Empty category", { selector: "td" })).not.toBeInTheDocument());
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Permanently delete "Empty category"'));
    expect(api.delete).toHaveBeenCalledWith("/api/categories/empty");
  });
  it.each(["linked products (including archived products)", "child categories (including archived categories)"])("shows the server deletion blocker: %s", async reason => {
    await load();vi.mocked(api.delete).mockRejectedValueOnce(new ApiError("Cannot delete category: it has " + reason + ".", 409));
    fireEvent.click(within(row("Empty category")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(reason);
    expect(screen.getByText("Empty category", { selector: "td" })).toBeInTheDocument();
  });
  it("preserves Archive and Restore actions", async () => {
    await load();fireEvent.click(within(row("Empty category")).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(within(row("Empty category")).getByRole("button", { name: "Restore" })).toBeEnabled());
    fireEvent.click(within(row("Empty category")).getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(within(row("Empty category")).getByRole("button", { name: "Archive" })).toBeEnabled());
    expect(api.post).toHaveBeenCalledWith("/api/categories/empty/archive", {});expect(api.post).toHaveBeenCalledWith("/api/categories/empty/restore", {});
  });
  it("renders roots then their ordered children with multiple nesting levels", async () => {
    records = [
      { ...category("other", "Other"), displayOrder: 1 },
      { ...category("digital", "Digital Cameras", "cameras"), displayOrder: 1 },
      category("compact", "Compact Cameras", "digital"), category("cameras", "Cameras & Optics"), category("lenses", "Lenses", "cameras"),
    ];
    await load();
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map(row => row.children[0].textContent)).toEqual(["Cameras & Optics", "Lenses", "Digital Cameras", "Compact Cameras", "Other"]);
    expect(rows.map(row => row.getAttribute("data-category-depth"))).toEqual(["0", "1", "1", "2", "0"]);
    expect(rows[3].children[0]).toHaveStyle({ paddingInlineStart: "48px" });
    expect(within(rows[0]).getByRole("button", { name: "Add subcategory" })).toBeEnabled();
  });
  it("keeps archived, orphaned and cyclic records visible with repairable parent choices", async () => {
    records = [category("orphan", "Orphan", "missing"), category("a", "Cycle A", "b"), category("b", "Cycle B", "a"), category("archived", "Archived root", undefined, false)];
    await load(); expect(screen.getAllByRole("row")).toHaveLength(5);
    expect(screen.getByText("Unavailable parent - edit to repair")).toBeInTheDocument();
    expect(screen.getByText("Invalid hierarchy - edit to repair")).toBeInTheDocument();
    expect(within(row("Archived root")).getByRole("button", { name: "Restore" })).toBeEnabled();
    const orphanRow = screen.getByText("Unavailable parent - edit to repair").closest("tr")!;
    fireEvent.click(within(orphanRow).getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Parent Category"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(api.put).toHaveBeenLastCalledWith("/api/categories/orphan", expect.objectContaining({ parentId: null })));
  });

});
