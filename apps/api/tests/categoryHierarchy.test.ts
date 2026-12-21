import { describe, expect, it } from "vitest";
import { categoryHierarchy, categorySubtreeIds } from "@noctella/shared";
const node = (id: string, parentId?: string | null, displayOrder = 0, isActive = true) => ({ id, name: id, parentId, displayOrder, isActive });
describe("safe category hierarchy", () => {
  it("orders roots and siblings deterministically, keeping all descendants directly after their parent", () => {
    const entries = categoryHierarchy([node("z-child", "a-root", 1), node("grandchild", "z-child"), node("b-root", null, 2), node("a-child", "a-root", 1), node("a-root")]);
    expect(entries.map(e => [e.category.id, e.depth])).toEqual([["a-root", 0], ["a-child", 1], ["z-child", 1], ["grandchild", 2], ["b-root", 0]]);
    expect(categorySubtreeIds(entries, "z-child")).toEqual(["z-child", "grandchild"]);
    expect(categorySubtreeIds(entries, "missing")).toEqual([]);
  });
  it("keeps orphaned and cyclic records visible once in Admin, but excludes every invalid or inactive public branch", () => {
    const records = [node("root"), node("good", "root"), node("hidden", "root", 0, false), node("hidden-child", "hidden"), node("orphan", "missing"), node("orphan-child", "orphan"), node("a", "b"), node("b", "a"), node("cycle-child", "a"), node("self", "self")];
    const admin = categoryHierarchy(records);
    expect(new Set(admin.map(e => e.category.id)).size).toBe(records.length);
    expect(admin.find(e => e.category.id === "orphan")?.issue).toBe("unavailable-parent");
    expect(admin.some(e => e.issue === "invalid-hierarchy")).toBe(true);
    expect(categoryHierarchy(records, { publicOnly: true }).map(e => e.category.id)).toEqual(["root", "good"]);
  });
  it("supports deep legacy trees without recursive stack overflow", () => {
    const records = Array.from({ length: 5000 }, (_, i) => node(String(i), i ? String(i - 1) : undefined));
    const entries = categoryHierarchy(records);
    expect(entries).toHaveLength(5000); expect(entries.at(-1)?.depth).toBe(4999);
  });
});
