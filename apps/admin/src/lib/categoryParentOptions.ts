import type { Category } from "@/lib/types";

/** Full ancestry labels disambiguate duplicate names; exclude self and descendants. */
export function categoryParentOptions(categories: Category[], editingId?: string) {
  const byId = new Map(categories.map(category => [category.id, category]));
  return categories.flatMap(category => {
    const names: string[] = [];
    const seen = new Set<string>();
    let node: Category | undefined = category;
    while (node) {
      if (node.id === editingId || seen.has(node.id)) return [];
      seen.add(node.id);
      names.unshift(`${node.name}${node.isActive ? "" : " (archived)"}`);
      node = node.parentId ? byId.get(node.parentId) : undefined;
    }
    return [{ id: category.id, label: names.join(" → ") }];
  }).sort((a, b) => a.label.localeCompare(b.label));
}
