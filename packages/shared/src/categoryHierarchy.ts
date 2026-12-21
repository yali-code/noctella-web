export interface HierarchyCategory {
  id: string;
  name: string;
  parentId?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}
export interface CategoryHierarchyEntry<T> {
  category: T;
  depth: number;
  issue?: "unavailable-parent" | "invalid-hierarchy";
}
const textOrder = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
/** Siblings: displayOrder, then name, then ID. Iterative traversal never follows a node twice. */
export function categoryHierarchy<T extends HierarchyCategory>(records: T[], options: { publicOnly?: boolean } = {}): CategoryHierarchyEntry<T>[] {
  const nodes = [...new Map(records.map(node => [node.id, node])).values()];
  const byId = new Map(nodes.map(node => [node.id, node]));
  const ordered = (items: T[]) => items.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || textOrder(a.name, b.name) || textOrder(a.id, b.id));
  const children = new Map<string, T[]>();
  for (const node of nodes) {
    if (node.parentId != null) {
      const group = children.get(node.parentId) ?? [];
      group.push(node); children.set(node.parentId, group);
    }
  }
  for (const group of children.values()) ordered(group);
  const entries: CategoryHierarchyEntry<T>[] = [], seen = new Set<string>();
  const visit = (root: T, issue?: CategoryHierarchyEntry<T>["issue"]) => {
    const stack: CategoryHierarchyEntry<T>[] = [{ category: root, depth: 0, issue }];
    while (stack.length) {
      const entry = stack.pop()!, node = entry.category;
      if (seen.has(node.id) || (options.publicOnly && node.isActive === false)) continue;
      seen.add(node.id); entries.push(entry);
      const group = children.get(node.id) ?? [];
      for (let i = group.length - 1; i >= 0; i--) stack.push({ category: group[i], depth: entry.depth + 1 });
    }
  };
  for (const root of ordered(nodes.filter(node => node.parentId == null))) visit(root);
  if (!options.publicOnly) {
    for (const orphan of ordered(nodes.filter(node => node.parentId != null && !byId.has(node.parentId)))) visit(orphan, "unavailable-parent");
    // Cycles and their attached branches remain visible and editable in Admin.
    for (const unresolved of ordered(nodes.filter(node => !seen.has(node.id)))) visit(unresolved, "invalid-hierarchy");
  }
  return entries;
}

/** A depth-first subtree is contiguous; one expansion is shared by product list and count. */
export function categorySubtreeIds<T extends HierarchyCategory>(entries: CategoryHierarchyEntry<T>[], rootId: string): string[] {
  const start = entries.findIndex(entry => entry.category.id === rootId);
  if (start < 0) return [];
  const ids = [rootId], depth = entries[start].depth;
  for (let i = start + 1; i < entries.length && entries[i].depth > depth; i++) ids.push(entries[i].category.id);
  return ids;
}
