import { eq, sql } from "drizzle-orm";
import { BadRequestError, ConflictError, NotFoundError } from "../../services/errors";
import type { CategoryPersistenceRecord } from "./types";

type Node = { id: string; parentId: string | null };
/** Include inactive nodes: archiving must not hide a cycle or a deletion blocker. */
function assertParent(nodes: Node[], id: string, parentId: unknown) {
  if (parentId == null) return;
  const parents = new Map(nodes.map(node => [node.id, node.parentId]));
  const seen = new Set([id]);
  let current = String(parentId);
  while (current) {
    if (seen.has(current)) throw new BadRequestError("Parent category would create a cycle (including self-parenting).");
    seen.add(current);
    if (!parents.has(current)) throw new BadRequestError("Parent category does not exist. Reload the categories and try again.");
    current = parents.get(current) ?? "";
  }
}
function assertDeletable(hasProduct: boolean, hasChild: boolean) {
  const reasons = [hasProduct && "linked products (including archived products)", hasChild && "child categories (including archived categories)"].filter(Boolean);
  if (reasons.length) throw new ConflictError(`Cannot delete category: it has ${reasons.join(" and ")}. Reassign them first or use Archive.`);
}

/**
 * Category hierarchy writes are serialized with validation in the same transaction.
 * SQLite callbacks stay synchronous. PostgreSQL uses a transaction-scoped table lock:
 * locking just the edited row would permit simultaneous A -> B and B -> A writes.
 * Deletion also locks product writes while checking all current links. No cascades.
 */
export function categoryMutations(db: any, schema: any, dialect: "sqlite" | "postgres") {
  const { categories, products } = schema;
  const normalize = (values: CategoryPersistenceRecord) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key,
    dialect === "postgres" && (key === "createdAt" || key === "updatedAt") && typeof value === "string" ? new Date(value)
      : dialect === "postgres" && key === "isActive" && typeof value === "boolean" ? Number(value) : value,
  ]));
  type Command = { kind: "create" | "update"; id: string; values: CategoryPersistenceRecord } | { kind: "delete"; id: string };
  function syncMutation(command: Command) {
    return db.transaction((tx: any) => {
      const nodes: Node[] = tx.select({ id: categories.id, parentId: categories.parentId }).from(categories).all();
      if (command.kind !== "create" && !nodes.some(node => node.id === command.id)) throw new NotFoundError("Category not found");
      if (command.kind === "delete") {
        const linked = tx.select({ id: products.id }).from(products).where(eq(products.categoryId, command.id)).limit(1).all();
        assertDeletable(linked.length > 0, nodes.some(node => node.parentId === command.id));
        tx.delete(categories).where(eq(categories.id, command.id)).run();
      } else {
        if ("parentId" in command.values) assertParent(nodes, command.id, command.values.parentId);
        if (command.kind === "create") tx.insert(categories).values(normalize(command.values)).run();
        else tx.update(categories).set(normalize(command.values)).where(eq(categories.id, command.id)).run();
      }
      return { id: command.id };
    }, { behavior: "immediate" });
  }
  async function pgMutation(command: Command) {
    return db.transaction(async (tx: any) => {
      await tx.execute(sql`LOCK TABLE ${categories} IN SHARE ROW EXCLUSIVE MODE`);
      if (command.kind === "delete") await tx.execute(sql`LOCK TABLE ${products} IN SHARE MODE`);
      const nodes: Node[] = await tx.select({ id: categories.id, parentId: categories.parentId }).from(categories);
      if (command.kind !== "create" && !nodes.some(node => node.id === command.id)) throw new NotFoundError("Category not found");
      if (command.kind === "delete") {
        const linked = await tx.select({ id: products.id }).from(products).where(eq(products.categoryId, command.id)).limit(1);
        assertDeletable(linked.length > 0, nodes.some(node => node.parentId === command.id));
        await tx.delete(categories).where(eq(categories.id, command.id));
      } else {
        if ("parentId" in command.values) assertParent(nodes, command.id, command.values.parentId);
        if (command.kind === "create") await tx.insert(categories).values(normalize(command.values));
        else await tx.update(categories).set(normalize(command.values)).where(eq(categories.id, command.id));
      }
      return { id: command.id };
    });
  }
  const execute = async (command: Command) => dialect === "sqlite" ? syncMutation(command) : pgMutation(command);
  return {
    create: ({ values }: { values: CategoryPersistenceRecord }) => execute({ kind: "create", id: String(values.id), values }),
    update: ({ id, values }: { id: string; values: CategoryPersistenceRecord }) => execute({ kind: "update", id, values }),
    delete: (id: string) => execute({ kind: "delete", id }),
  };
}
