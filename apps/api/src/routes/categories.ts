import { Router } from "express";
import { requirePermission } from "../auth/permissions";
import { db, dbRuntime } from "../db/client";
import * as sqliteSchema from "../db/schema.sqlite";
import * as postgresSchema from "../db/schema.postgres";
import { categorySkuEnabled, stockCategoryOptions } from "../repositories/product-write/categorySku";
import {
  archiveCategory,
  deleteCategory,
  createCategory,
  getCategoryById,
  listCategories,
  restoreCategory,
  updateCategory,
} from "../services/categories";
import { categoryListQuerySchema, createCategorySchema, updateCategorySchema } from "../validation/category";
import { handleRouteError } from "./errorHandler";

const router = Router();

router.get("/", requirePermission("products.view"), async (req, res) => {
  try {
    const query = categoryListQuerySchema.parse(req.query);
    const result = await listCategories(db, query);
    res.json(result);
  } catch (err) {
    handleRouteError(err, res);
  }
});

router.get("/stock-acceptance-options", requirePermission("products.view"), async (_req, res) => {
  try {
    const schema = dbRuntime.driver === "sqlite" ? sqliteSchema : postgresSchema;
    const nodes = await (db as any).select().from(schema.categories);
    const codes = categorySkuEnabled() ? await (db as any).select().from(schema.categorySkuCodes) : [];
    res.json({ items: stockCategoryOptions(nodes, codes, categorySkuEnabled()) });
  } catch (err) { handleRouteError(err, res); }
});

router.get("/:id", requirePermission("products.view"), async (req, res) => {
  try {
    const category = await getCategoryById(db, req.params.id);
    res.json(category);
  } catch (err) {
    handleRouteError(err, res);
  }
});

router.post("/", requirePermission("products.edit"), async (req, res) => {
  try {
    const input = createCategorySchema.parse(req.body);
    const category = await createCategory(db, input);
    res.status(201).json(category);
  } catch (err) {
    handleRouteError(err, res);
  }
});

router.put("/:id", requirePermission("products.edit"), async (req, res) => {
  try {
    const input = updateCategorySchema.parse(req.body);
    const category = await updateCategory(db, req.params.id, input);
    res.json(category);
  } catch (err) {
    handleRouteError(err, res);
  }
});

router.post("/:id/archive", requirePermission("products.edit"), async (req, res) => {
  try {
    const category = await archiveCategory(db, req.params.id);
    res.json(category);
  } catch (err) {
    handleRouteError(err, res);
  }
});

router.post("/:id/restore", requirePermission("products.edit"), async (req, res) => {
  try {
    const category = await restoreCategory(db, req.params.id);
    res.json(category);
  } catch (err) {
    handleRouteError(err, res);
  }
});

router.delete("/:id", requirePermission("products.edit"), async (req, res) => {
  try {
    await deleteCategory(db, req.params.id);
    res.status(204).end();
  } catch (err) {
    handleRouteError(err, res);
  }
});

export default router;
