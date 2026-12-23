import { Router } from "express";
import { requirePermission } from "../auth/permissions";
import { db, dbRuntime } from "../db/client";
import { listStockAcceptanceCategoryOptions } from "../services/stockAcceptanceCategories";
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
    res.json({ items: await listStockAcceptanceCategoryOptions(db, dbRuntime.driver) });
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
