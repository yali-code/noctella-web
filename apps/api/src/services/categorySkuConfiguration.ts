import { sql } from "drizzle-orm";
import { resolveCategorySkuPrefix } from "../repositories/product-write/categorySku";
import { BadRequestError } from "./errors";

export interface CategorySkuCode { categoryId: string; parentCategoryId: string | null; code: string }
export interface CategorySkuProposal { codes: CategorySkuCode[]; allowedLeafIds: string[] }

/** Activation is insert-only. A changed mapping requires a separate reviewed migration. */
export function planCategorySkuCodes(nodes: any[], existing: CategorySkuCode[], proposal: CategorySkuProposal) {
  if (!Array.isArray(proposal.codes) || !Array.isArray(proposal.allowedLeafIds) || !proposal.codes.length ||
      new Set(proposal.codes.map(row => row.categoryId)).size !== proposal.codes.length ||
      new Set(proposal.allowedLeafIds).size !== proposal.allowedLeafIds.length) throw new BadRequestError("Invalid category-code proposal.");
  for (const row of proposal.codes) {
    const node = nodes.find(node => node.id === row.categoryId);
    if (!node || (node.parentId ?? null) !== row.parentCategoryId ||
        !(row.parentCategoryId == null ? /^[A-Z][a-z]{2}$/ : /^[a-z]{3}$/).test(row.code)) throw new BadRequestError("Category-code identity or parent mismatch.");
    const previous = existing.find(code => code.categoryId === row.categoryId);
    if (previous && (previous.code !== row.code || previous.parentCategoryId !== row.parentCategoryId)) throw new BadRequestError("Existing category SKU mapping is immutable.");
  }
  const additions = proposal.codes.filter(row => !existing.some(code => code.categoryId === row.categoryId));
  const combined = [...existing, ...additions];
  for (const id of proposal.allowedLeafIds) resolveCategorySkuPrefix(nodes, combined, id);
  return additions;
}

export async function configureCategorySkuCodes(db: any, schema: any, driver: string, proposal: CategorySkuProposal, apply = false) {
  if (driver === "sqlite") {
    return db.transaction((tx: any) => {
      const additions = planCategorySkuCodes(tx.select().from(schema.categories).all(), tx.select().from(schema.categorySkuCodes).all(), proposal);
      if (apply && additions.length) tx.insert(schema.categorySkuCodes).values(additions).run();
      return { applied: apply, additions: additions.length, validatedLeaves: proposal.allowedLeafIds.length };
    }, { behavior: "immediate" });
  }
  return db.transaction(async (tx: any) => {
    await tx.execute(sql`LOCK TABLE ${schema.categories} IN SHARE MODE`);
    await tx.execute(sql`LOCK TABLE ${schema.categorySkuCodes} IN SHARE ROW EXCLUSIVE MODE`);
    const additions = planCategorySkuCodes(await tx.select().from(schema.categories), await tx.select().from(schema.categorySkuCodes), proposal);
    if (apply && additions.length) await tx.insert(schema.categorySkuCodes).values(additions);
    return { applied: apply, additions: additions.length, validatedLeaves: proposal.allowedLeafIds.length };
  });
}
