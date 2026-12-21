// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CategoriesPage from "@/app/categories/page";
import { CategoryPageClient } from "@/app/category/[slug]/CategoryPageClient";
import { CategoryDiscovery } from "@/components/CategoryDiscovery";
import { api, ApiError } from "@/lib/api";

const navigation = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={String(href)} {...props}>{children}</a> }));
vi.mock("@/lib/api", async original => ({ ...await original<typeof import("@/lib/api")>(), api: { get: vi.fn() } }));
const root = { id: "cameras", name: "Cameras & Optics", slug: "cameras-optics", displayOrder: 0 };
const child = { id: "digital", name: "Digital Cameras", slug: "digital-cameras", parentId: "cameras", displayOrder: 0 };
const leaf = { id: "compact", name: "Compact Cameras", slug: "compact-cameras", parentId: "digital", displayOrder: 0 };
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.get).mockImplementation(async path => {
    if (path.includes("/products?")) return { items: [], total: 0, page: 1, pageSize: 12 } as never;
    if (path.endsWith("/categories")) return { items: [child, leaf, root, { id: "orphan", name: "Orphan", slug: "orphan", parentId: "missing" }, { id: "cycle", name: "Cycle", slug: "cycle", parentId: "cycle" }] } as never;
    if (path.endsWith(root.slug)) return { ...root, ancestors: [], children: [child] } as never;
    if (path.endsWith(child.slug)) return { ...child, ancestors: [root], children: [leaf] } as never;
    return { ...leaf, ancestors: [root, child], children: [] } as never;
  });
});
describe("public category hierarchy navigation", () => {
  it("shows valid roots only on Categories, without promoting children, orphans or cycles", async () => {
    render(<CategoriesPage />);
    const nav = await screen.findByRole("navigation", { name: "Top-level categories" });
    expect(within(nav).getAllByRole("link").map(link => link.textContent)).toEqual([root.name]);
    expect(within(nav).getByRole("link").getAttribute("href")).toBe("/category/cameras-optics");
    expect(screen.queryByText(child.name)).toBeNull();
  });
  it("shows roots only in home discovery, preserving All categories", () => {
    render(<CategoryDiscovery categories={[child, root, leaf]} />);
    expect(screen.getAllByRole("link").map(link => link.textContent)).toEqual(["All categories", root.name]);
  });
  it("shows Digital Cameras above the product grid on Cameras & Optics, even with no products", async () => {
    render(<CategoryPageClient slug={root.slug} page={1} />);
    const childNav = await screen.findByRole("navigation", { name: "Child categories" });
    expect(within(childNav).getByRole("link", { name: child.name }).getAttribute("href")).toBe("/category/digital-cameras");
    const empty = await screen.findByText("No products in this category yet.");
    expect(childNav.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Category breadcrumbs" })).getByRole("link", { name: "Categories" }).getAttribute("href")).toBe("/categories");
  });
  it("supports direct multi-level URLs, children and complete parent breadcrumbs", async () => {
    const view = render(<CategoryPageClient slug={child.slug} page={1} />);
    const breadcrumb = await screen.findByRole("link", { name: root.name });
    expect(breadcrumb.getAttribute("href")).toBe("/category/cameras-optics");
    expect(screen.getByRole("link", { name: leaf.name }).getAttribute("href")).toBe("/category/compact-cameras");
    view.rerender(<CategoryPageClient slug={leaf.slug} page={1} />);
    expect(await screen.findByRole("heading", { name: leaf.name })).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Category breadcrumbs" })).getAllByRole("link").map(link => link.textContent)).toEqual(["Categories", root.name, child.name]);
    expect(screen.queryByRole("navigation", { name: "Child categories" })).toBeNull();
  });
  it("does not leak old child or parent navigation while a new category is pending", async () => {
    const view = render(<CategoryPageClient slug={child.slug} page={1} />);
    await screen.findByRole("link", { name: leaf.name });
    vi.mocked(api.get).mockImplementation(() => new Promise(() => {}));
    view.rerender(<CategoryPageClient slug="pending" page={1} />);
    expect(screen.queryByRole("link", { name: leaf.name })).toBeNull();
    expect(screen.queryByRole("link", { name: root.name })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Loading...");
  });
  it("preserves category-list error and empty states", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("offline"));render(<CategoriesPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("loading categories");cleanup();
    vi.mocked(api.get).mockResolvedValueOnce({ items: [] } as never);render(<CategoriesPage />);
    expect(await screen.findByText("No categories are available yet.")).toBeTruthy();
  });
  it("shows category failures without stale navigation, and treats invalid direct URLs as not found", async () => {
    vi.mocked(api.get).mockImplementation(async path => { if (!path.includes("/products?")) throw new Error("offline"); return { items: [], total: 0 } as never; });
    render(<CategoryPageClient slug="bad" page={1} />);
    expect((await screen.findByRole("alert")).textContent).toContain("loading this category");cleanup();
    vi.mocked(api.get).mockImplementation(async path => { if (!path.includes("/products?")) throw new ApiError("missing", 404); return { items: [], total: 0 } as never; });
    render(<CategoryPageClient slug="inactive" page={1} />);
    expect(await screen.findByRole("heading", { name: "Category not found" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Child categories" })).toBeNull();
  });
});
