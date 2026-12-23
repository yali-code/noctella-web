import { eq, like, sql } from "drizzle-orm";
import { BadRequestError } from "../../services/errors";

type Node = { id: string; name: string; parentId: string | null; isActive: boolean | number };
type Code = { categoryId: string; parentCategoryId: string | null; code: string };
export const categorySkuEnabled = () => process.env.AI_INTAKE_CATEGORY_SKU_ENABLED === "true";
const active = (node: Node) => node.isActive === true || node.isActive === 1;

/** Names are display-only. Both levels are bound to persistent category identities. */
export function resolveCategorySkuPrefix(nodes: Node[], codes: Code[], categoryId: string): string {
  const leaf = nodes.find(node => node.id === categoryId);
  const parent = leaf && nodes.find(node => node.id === leaf.parentId);
  const leafCodes = codes.filter(code => code.categoryId === categoryId);
  const rootCodes = codes.filter(code => code.categoryId === parent?.id);
  if (!leaf || !parent || !active(leaf) || !active(parent) || parent.parentId != null ||
      nodes.some(node => node.parentId === leaf.id) || leafCodes.length !== 1 || rootCodes.length !== 1) {
    throw new BadRequestError("Stock Acceptance requires an active coded leaf category and its active top-level parent.");
  }
  const root = rootCodes[0], child = leafCodes[0];
  if (root.parentCategoryId != null || child.parentCategoryId !== parent.id ||
      !/^[A-Z][a-z]{2}$/.test(root.code) || !/^[a-z]{3}$/.test(child.code) ||
      codes.some(code => code.categoryId !== parent.id && code.parentCategoryId == null && code.code === root.code) ||
      codes.some(code => code.categoryId !== leaf.id && code.parentCategoryId === parent.id && code.code === child.code)) {
    throw new BadRequestError("Category SKU codes or their identity-bound hierarchy are missing or ambiguous.");
  }
  return `${root.code}-${child.code}`;
}

type Result<T> = T | Promise<T>;
const chain = <T, U>(value: Result<T>, next: (value: T) => Result<U>): Result<U> => value instanceof Promise ? value.then(next) : next(value);
const rows = (query: any, sync: boolean): Result<any[]> => sync ? query.all() : Promise.resolve(query);
const run = (query: any, sync: boolean): Result<any> => sync ? query.run() : Promise.resolve(query);

/** Caller owns the Product/Inventory/intake transaction. Never call outside that transaction. */
export function allocateCategorySkuInTransaction(tx: any, schema: any, execution: "synchronous" | "asynchronous", categoryId: string): Result<string> {
  const sync = execution === "synchronous";
  const { categories, categorySkuCodes, productSkuSequence, products } = schema;
  // SHARE protects the whole hierarchy (including absence of children) from edits until commit.
  // Acquire before sequence/product writes, consistently with categoryMutations' lock order.
  const lock = sync ? undefined : Promise.resolve(tx.execute(sql`LOCK TABLE ${categories}, ${categorySkuCodes} IN SHARE MODE`));
  return chain(lock, () => chain(rows(tx.select().from(categories), sync), nodes =>
    chain(rows(tx.select().from(categorySkuCodes), sync), codes => {
      const prefix = resolveCategorySkuPrefix(nodes, codes, categoryId);
      const id = `category:${prefix}`;
      return chain(run(tx.insert(productSkuSequence).values({ id, nextValue: 1 }).onConflictDoNothing(), sync), () => {
        const query = tx.select().from(productSkuSequence).where(eq(productSkuSequence.id, id));
        return chain(rows(sync ? query : query.for("update"), sync), counters =>
          chain(rows(tx.select({ sku: products.sku }).from(products).where(like(products.sku, `${prefix}-%`)), sync), existing => {
            let highest = 0;
            for (const row of existing) {
              // prefix is restricted to ASCII letters and hyphen above; no regex metacharacters.
              const match = new RegExp(`^${prefix}-(\\d+)$`).exec(row.sku);
              if (!match) continue;
              const value = Number(match[1]);
              if (!Number.isSafeInteger(value) || value >= 2147483647) throw new BadRequestError("Category SKU namespace is exhausted.");
              highest = Math.max(highest, value);
            }
            const stored = Number(counters[0]?.nextValue);
            if (!Number.isSafeInteger(stored) || stored < 1) throw new BadRequestError("Category SKU counter is invalid.");
            const next = Math.max(stored, highest + 1);
            if (next >= 2147483647) throw new BadRequestError("Category SKU namespace is exhausted.");
            return chain(run(tx.update(productSkuSequence).set({ nextValue: next + 1 }).where(eq(productSkuSequence.id, id)), sync), () => `${prefix}-${String(next).padStart(4, "0")}`);
          }));
      });
    })));
}

/** Same resolver as allocation; all categories, including inactive children, participate. */
export function stockCategoryOptions(nodes: Node[], codes: Code[], enabled: boolean) {
  return nodes.map(node => {
    let skuPrefix: string | null = null;
    try { skuPrefix = resolveCategorySkuPrefix(nodes, codes, node.id); } catch { /* Invalid paths remain visible but disabled. */ }
    const seen = new Set<string>(); const parts: string[] = []; let current: Node | undefined = node;
    while (current && !seen.has(current.id)) { seen.add(current.id); parts.unshift(current.name); current = nodes.find(item => item.id === current?.parentId); }
    return { id: node.id, name: node.name, path: parts.join(" > "), skuPrefix, stockAcceptanceAllowed: enabled ? skuPrefix !== null : active(node) };
  });
}
