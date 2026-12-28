import { z } from "zod";
import { Router } from "express";

import { adjustedFinancials, customerProjection, executeSalesCommand, financeSummary, getInvoice, getInvoiceEvents, getInvoiceIssueReadiness, getSaleCompletionReadiness, listFinanceEntries, listInvoices, listSales, refundSummary, reversalSummary, saleProjection } from "../services/erpSalesFinanceBridge";
import { getCompanyProfile, upsertCompanyProfile } from "../services/companyProfile";
import multer from "multer";
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { categories, collections, erpIntegrationAudit, erpIntegrationClients, erpSyncCheckpoints, productPhotos, stockMovements, products } from "../db/schema";
import { acknowledge, authenticateErp, capabilities, checkpoint, getProductProjection, health, identityCheck, isVersionSupported, listProductProjections, PRODUCT_FIELD_MAPPING, validateCommandEnvelope, versionInfo, audit } from "../services/erpIntegration";
import { barcode, deleteProductPhoto, executeCreateProduct, executeStockAdjustment, executeUpdateProduct, labelData, reorderProductPhotos, setPrimaryProductPhoto, updateProductPhoto, uploadProductPhoto, workspace } from "../services/erpInventoryBridge";
import { createRequireAuth, requirePermission } from "../auth/permissions";
import { handleRouteError } from "./errorHandler";
import { createProductPhotoUploadHandler } from "./productPhotoUpload";
import { photoOwnershipFencingEnabled } from "../services/photoOwnershipFencing";
import { PhotoUploadError } from "../services/photoUploadAdmission";
import { getProductById } from "../services/products";
import { uploadFencedProductPhoto } from "../services/w2FencedProductPhotoOwner";
import { executePurchaseCommand, executeSupplierCommand, getPurchase, getPurchaseEvents, getPurchaseLandedCostSummary, listPurchases, listSuppliers, productPurchaseHistory } from "../services/erpPurchasingBridge";
import { addConsent, addNote, createCustomer, executeMerge, getConsents, getCustomer, getPreferences, getStatistics, listCustomers, listNotes, mergeCandidates, related, setPreferences, tagCustomer, timeline, updateCustomer } from "../services/erpCustomerBridge";
import * as warehouse from "../services/erpWarehouseBridge";
import * as reports from "../services/erpReportsAnalyticsBridge";
import { stockReceiptsReport, salesActivityReport } from "../services/datedReports";
import { getProductCostBreakdown, addInvoiceIntakeFile, approveInvoiceCostSet, cancelInvoiceCostSet, cancelInvoiceIntake, createInvoiceCostSet, extractInvoiceIntake, getInvoiceCostSet, getInvoiceIntakeFile, listInvoiceCostSetProductCandidates, listInvoiceCostSets, previewInvoiceCostSetAllocation, reviewInvoiceIntake, setInvoiceCostSetProducts, setInvoiceIntakeBankDebit } from "../services/invoiceIntakes";
import { INVOICE_FILE_MAX_BYTES, INVOICE_FILE_SIZE_MESSAGE } from "../services/invoiceFileGuard";
import { BadRequestError } from "../services/errors";
import { previewEbayReportSales, processEbayReportSales, resolveEbayReportSale } from "../services/marketplaceReportSales";
import { EBAY_STATEMENT_MAX_BYTES, importEbayStatement, listEbayStatementMonths, previewEbayStatement } from "../services/ebayStatements";
import { createInvoiceCostSetSchema, invoiceCostSetCandidatesQuerySchema, invoiceCostSetListQuerySchema, invoiceCostSetProductsSchema, invoiceIntakeBankDebitSchema, invoiceIntakeReviewSchema, invoiceIntakeUploadFieldsSchema } from "../validation/invoiceIntake";
import { createReadStream } from "node:fs";
import { buildErpMigrationManifestPreview, buildErpMigrationPreview, capabilities as migrationCapabilities, detectErpMigrationConflicts, ERP_MIGRATION_MAX_BYTES, validateErpMigrationSource } from "../services/erpMigration";

const router = Router();
const requireAdminSession = createRequireAuth(db);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const ebayStatementUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: EBAY_STATEMENT_MAX_BYTES, files: 1 } });
const invoiceUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: INVOICE_FILE_MAX_BYTES, files: 1 } });
const key = (req: any) => req.header("X-Noctella-ERP-Key");
const version = (req: any) => req.header("X-Noctella-ERP-Client-Version");
const requestId = (req: any) => req.header("X-Noctella-ERP-Request-Id");
async function requireErp(req: any, res: any, next: any) { let auth: Awaited<ReturnType<typeof authenticateErp>>; try { auth = await authenticateErp(db, key(req), version(req), requestId(req)); } catch (err) { handleRouteError(err, res); return; } if (!auth.ok) return res.status(401).json({ error: auth.error }); if (!isVersionSupported(version(req))) return res.status(409).json({ error: "ERP client version is not supported", version: versionInfo(version(req)) }); req.erp=auth; next(); }

router.options("*", (req, res) => { const allow=(process.env.ERP_CORS_ORIGINS??"").split(",").map(s=>s.trim()).filter(Boolean); const origin=req.header("origin"); if(origin && allow.includes(origin)) res.header("Access-Control-Allow-Origin", origin); res.header("Access-Control-Allow-Headers", "Content-Type,X-Noctella-ERP-Key,X-Noctella-ERP-Client-Version,X-Noctella-ERP-Request-Id"); res.sendStatus(204); });
router.get("/version", (req, res) => res.json(versionInfo(version(req))));
router.get("/health", async (req, res) => { try { const publicOnly=!key(req); const h=await health(db); res.json(publicOnly ? { status: h.status, apiVersion: h.apiVersion, serverTime: h.serverTime } : h); } catch (err) { handleRouteError(err, res); } });
router.get("/capabilities", requireErp, (_req, res) => res.json(capabilities()));

function parseMigrationPayload(req: any, res: any) { const len=Number(req.header("content-length") ?? 0); if (len > ERP_MIGRATION_MAX_BYTES) { res.status(413).json({ error:"ERP migration preview payload is too large" }); return null; } return req.body?.source ?? req.body ?? {}; }
async function auditMigration(req:any, action:string, result:any, success=true, errorCode?:string) { await audit(db, req.erp?.clientId ?? null, requestId(req), action, success?"Success":"Failure", { sourceType:result?.sourceType, sourceFingerprint:result?.fingerprint?.value, entityCounts:result?.entityCounts, conflictCount:result?.conflicts?.length ?? 0, blockingCount:result?.summary?.blockingCount ?? result?.issues?.filter?.((i:any)=>i.severity==="Blocking")?.length ?? 0, dryRun:true }, errorCode); }
router.get("/migration/capabilities", requireErp, (_req, res) => res.json(migrationCapabilities()));
router.get("/migration/mapping", requireErp, (_req, res) => res.json({ mappingVersion:"sprint17-preview-v1", productFields: PRODUCT_FIELD_MAPPING, classifications:["mapped","metadata","derived","deferred","unsupported"], dryRun:true }));
router.post("/migration/validate", requireErp, async (req:any, res) => { const payload=parseMigrationPayload(req,res); if (!payload) return; const result=validateErpMigrationSource(payload, req.body?.sourceType); await auditMigration(req,"ErpMigrationValidate",result,result.ok,result.ok?undefined:"VALIDATION_FAILED"); res.status(result.ok?200:400).json(result); });
router.post("/migration/preview", requireErp, async (req:any, res) => { const payload=parseMigrationPayload(req,res); if (!payload) return; const result=await buildErpMigrationPreview(db,payload,req.body?.sourceType); await auditMigration(req,"ErpMigrationPreview",result,result.ok,result.ok?undefined:"PREVIEW_BLOCKED"); res.status(result.ok?200:400).json(result); });
router.post("/migration/conflicts", requireErp, async (req:any, res) => { const payload=parseMigrationPayload(req,res); if (!payload) return; const conflicts=await detectErpMigrationConflicts(db,payload); res.json({ dryRun:true, conflicts }); });
router.post("/migration/manifest-preview", requireErp, async (req:any, res) => { const payload=parseMigrationPayload(req,res); if (!payload) return; const result=await buildErpMigrationManifestPreview(db,payload,req.body?.sourceType); await auditMigration(req,"ErpMigrationManifestPreview",result,result.ok,result.ok?undefined:"MANIFEST_BLOCKED"); res.status(result.ok?200:400).json(result.manifestPreview); });




router.get("/reports/capabilities", requireErp, (_req, res) => res.json(reports.capabilities()));
router.get("/reports/dashboard", requireErp, async (req:any, res) => { try { res.json(await reports.dashboard(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/reports/stock-receipts", requireErp, async(req:any,res)=>{try{res.json(await stockReceiptsReport(db,req.query));}catch(err){handleRouteError(err,res);}});
router.get("/reports/sales-activity", requireErp, async(req:any,res)=>{try{res.json(await salesActivityReport(db,req.query));}catch(err){handleRouteError(err,res);}});
router.get("/reports/inventory", requireErp, async (req:any, res) => { try { res.json(await reports.inventoryReport(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/reports/inventory/aging", requireErp, async (req:any, res) => { try { res.json(await reports.stockAging(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/reports/inventory/readiness", requireErp, async (req:any, res) => { try { res.json(await reports.inventoryReport(db, req.query)); } catch (err) { handleRouteError(err, res); } });
for (const reportType of ["purchasing","suppliers","sales","channels","finance","profit","cashflow-summary","customers","returns-refunds","shipping","warehouse"]) router.get(`/reports/${reportType}`, requireErp, async (req:any, res) => { try { res.json(await reports.genericReport(db, reportType, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/reports/suppliers/:id", requireErp, async (req:any, res) => { try { const r:any=await reports.genericReport(db, "suppliers", req.query); res.json({ ...r, supplier:r.suppliers.find((s:any)=>s.id===req.params.id)??null }); } catch (err) { handleRouteError(err, res); } });
router.get("/reports/channels/:channel", requireErp, async (req:any, res) => { try { res.json({ ...(await reports.genericReport(db, "channels", { ...req.query, channel:req.params.channel })), channel:req.params.channel }); } catch (err) { handleRouteError(err, res); } });
router.get("/reports/customers/segments", requireErp, async (req:any, res) => { try { res.json(await reports.genericReport(db, "customers", req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/reports/customers/:id", requireErp, async (req:any, res) => { try { const r:any=await reports.genericReport(db, "customers", req.query); res.json({ ...r, customer:r.customers.find((c:any)=>c.id===req.params.id)??null }); } catch (err) { handleRouteError(err, res); } });
router.get("/reports/:reportType/export", requireErp, async (req:any, res) => { try { const out:any=await reports.exportReport(db, req.params.reportType, String(req.query.format??"json"), req.query, req.erp?.clientId, requestId(req)); if (out.contentType) { res.setHeader("Content-Type", out.contentType); res.setHeader("Content-Disposition", `attachment; filename="${out.filename}"`); res.send(out.body); } else res.json(out); } catch (err) { handleRouteError(err, res); } });

router.get("/warehouses", requireErp, async (_req, res) => { try { res.json({ items: await warehouse.listWarehouses(db) }); } catch (err) { handleRouteError(err, res); } });
router.get("/warehouses/:id", requireErp, async (req, res) => { try { res.json(await warehouse.getWarehouse(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/warehouse/locations", requireErp, async (req, res) => { try { res.json({ items: await warehouse.listWarehouseLocations(db, req.query.warehouseId as string | undefined) }); } catch (err) { handleRouteError(err, res); } });
router.get("/products/:id/warehouse-availability", requireErp, async (req, res) => { try { res.json(await warehouse.availability(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/products/:id/locations", requireErp, async (req, res) => { try { res.json({ items: await warehouse.getProductLocations(db, req.params.id) }); } catch (err) { handleRouteError(err, res); } });
router.get("/reservations", requireErp, async (req, res) => { try { res.json({ items: await warehouse.listReservations(db, req.query) }); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:orderId/reservations", requireErp, async (req, res) => { try { res.json({ items: await warehouse.listReservations(db, { ...req.query, orderId:req.params.orderId }) }); } catch (err) { handleRouteError(err, res); } });
router.get("/products/:productId/reservations", requireErp, async (req, res) => { try { res.json({ items: await warehouse.listReservations(db, { ...req.query, productId:req.params.productId }) }); } catch (err) { handleRouteError(err, res); } });
router.get("/picking", requireErp, async (req, res) => { try { res.json({ items: await warehouse.listPickingTasks(db, req.query) }); } catch (err) { handleRouteError(err, res); } });
router.get("/picking/:id", requireErp, async (req, res) => { try { res.json(await warehouse.getPickingTaskDetail(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:orderId/picking", requireErp, async (req, res) => { try { res.json({ items: await warehouse.listPickingTasks(db, { orderId:req.params.orderId }) }); } catch (err) { handleRouteError(err, res); } });
router.get("/packing", requireErp, async (req, res) => { try { res.json({ items: await warehouse.listPackingTasks(db, req.query) }); } catch (err) { handleRouteError(err, res); } });
router.get("/packing/:id", requireErp, async (req, res) => { try { res.json(await warehouse.getPackingTaskDetail(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:orderId/packing", requireErp, async (req, res) => { try { res.json({ items: await warehouse.listPackingTasks(db, { orderId:req.params.orderId }) }); } catch (err) { handleRouteError(err, res); } });
router.get("/warehouse/shipment-ready", requireErp, async (_req, res) => { try { res.json({ items: await warehouse.shipmentReadyQueue(db) }); } catch (err) { handleRouteError(err, res); } });
router.get("/warehouse/events", requireErp, async (req, res) => { try { res.json({ items: await warehouse.warehouseEvents(db, req.query) }); } catch (err) { handleRouteError(err, res); } });
router.get("/products/:id/warehouse-history", requireErp, async (req, res) => { try { res.json({ items: await warehouse.warehouseEvents(db, { ...req.query, productId:req.params.id }) }); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:id/warehouse-history", requireErp, async (req, res) => { try { res.json({ items: await warehouse.warehouseEvents(db, { ...req.query, orderId:req.params.id }) }); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/warehouses/create", requireErp, async (req:any, res) => { try { res.status(201).json(await warehouse.createWarehouse(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/warehouses/:id/deactivate", requireErp, async (req:any, res) => { try { res.json(await warehouse.updateWarehouseStatus(db, req.erp.clientId, req.body, req.params.id, "Inactive")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/warehouses/:id/reactivate", requireErp, async (req:any, res) => { try { res.json(await warehouse.updateWarehouseStatus(db, req.erp.clientId, req.body, req.params.id, "Active")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/warehouse-locations/create", requireErp, async (req:any, res) => { try { res.status(201).json(await warehouse.createWarehouseLocation(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/product-locations/assign", requireErp, async (req:any, res) => { try { res.status(201).json(await warehouse.assignProductLocation(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/reservations/create", requireErp, async (req:any, res) => { try { res.status(201).json(await warehouse.createReservation(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/reservations/:reservationId/release", requireErp, async (req:any, res) => { try { res.json(await warehouse.changeReservation(db, req.erp.clientId, req.body, req.params.reservationId, "Released")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/reservations/:reservationId/cancel", requireErp, async (req:any, res) => { try { res.json(await warehouse.changeReservation(db, req.erp.clientId, req.body, req.params.reservationId, "Cancelled")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/reservations/:reservationId/consume", requireErp, async (req:any, res) => { try { res.json(await warehouse.changeReservation(db, req.erp.clientId, req.body, req.params.reservationId, "Consumed")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/orders/:orderId/reservations/reconcile", requireErp, async (_req:any, res) => res.json({ status:"Succeeded", reconciled:false, explicitOnly:true }));
router.post("/commands/orders/:orderId/picking/create", requireErp, async (req:any, res) => { try { res.status(201).json(await warehouse.createPickingTask(db, req.erp.clientId, req.body, req.params.orderId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/picking/:taskId/start", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePicking(db, req.erp.clientId, req.body, req.params.taskId, "StartPickingTask")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/picking/:taskId/lines/:lineId/confirm", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePicking(db, req.erp.clientId, req.body, req.params.taskId, "ConfirmPickedLine", req.params.lineId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/picking/:taskId/lines/:lineId/short", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePicking(db, req.erp.clientId, req.body, req.params.taskId, "MarkPickingShort", req.params.lineId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/picking/:taskId/complete", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePicking(db, req.erp.clientId, req.body, req.params.taskId, "CompletePickingTask")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/picking/:taskId/cancel", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePicking(db, req.erp.clientId, req.body, req.params.taskId, "CancelPickingTask")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/orders/:orderId/packing/create", requireErp, async (req:any, res) => { try { res.status(201).json(await warehouse.createPackingTask(db, req.erp.clientId, req.body, req.params.orderId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/packing/:taskId/start", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePacking(db, req.erp.clientId, req.body, req.params.taskId, "StartPackingTask")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/packing/:taskId/update", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePacking(db, req.erp.clientId, req.body, req.params.taskId, "UpdatePackingTask")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/packing/:taskId/complete", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePacking(db, req.erp.clientId, req.body, req.params.taskId, "CompletePackingTask")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/packing/:taskId/ready-for-shipment", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePacking(db, req.erp.clientId, req.body, req.params.taskId, "MarkPackingReady")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/packing/:taskId/cancel", requireErp, async (req:any, res) => { try { res.json(await warehouse.updatePacking(db, req.erp.clientId, req.body, req.params.taskId, "CancelPackingTask")); } catch (err) { handleRouteError(err, res); } });

router.get("/sales", requireErp, async (req, res) => { try { res.json(await listSales(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/sales/:id", requireErp, async (req, res) => { try { res.json(await saleProjection(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:id/sales-summary", requireErp, async (req, res) => { try { res.json(await saleProjection(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:id/financials", requireErp, async (req, res) => { try { res.json(await adjustedFinancials(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:id/refund-summary", requireErp, async (req, res) => { try { res.json(await refundSummary(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:id/reversal-summary", requireErp, async (req, res) => { try { res.json(await reversalSummary(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:orderId/complete-sale/readiness", requireErp, async (req, res) => { try { res.json(await getSaleCompletionReadiness(db, req.params.orderId)); } catch (err) { handleRouteError(err, res); } });
router.get("/customers", requireErp, async (req, res) => { try { res.json(await listCustomers(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id", requireErp, async (req, res) => { try { const c=await getCustomer(db, req.params.id); if(!c) return res.status(404).json({ error:"Customer not found" }); res.json(c); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/orders", requireErp, async (req, res) => { try { res.json(await related(db, req.params.id, "orders")); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/invoices", requireErp, async (req, res) => { try { res.json(await related(db, req.params.id, "invoices")); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/refunds", requireErp, async (req, res) => { try { res.json(await related(db, req.params.id, "refunds")); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/returns", requireErp, async (req, res) => { try { res.json(await related(db, req.params.id, "returns")); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/history", requireErp, async (req, res) => { try { res.json(await timeline(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/preferences", requireErp, async (req, res) => { try { res.json(await getPreferences(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/statistics", requireErp, async (req, res) => { try { res.json(await getStatistics(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/consents", requireErp, async (req, res) => { try { res.json(await getConsents(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/watchlist", requireErp, async (req, res) => { try { res.json(await related(db, req.params.id, "watchlist")); } catch (err) { handleRouteError(err, res); } });
router.get("/customers/:id/notes", requireErp, async (req, res) => { try { res.json(await listNotes(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.post("/customers/create", requireErp, async (req:any, res) => { try { res.status(201).json(await createCustomer(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/customers/update", requireErp, async (req:any, res) => { try { res.json(await updateCustomer(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/customers/add-note", requireErp, async (req:any, res) => { try { res.status(201).json(await addNote(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/customers/tag", requireErp, async (req:any, res) => { try { res.json(await tagCustomer(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/customers/preferences", requireErp, async (req:any, res) => { try { res.json(await setPreferences(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/customers/consents", requireErp, async (req:any, res) => { try { res.status(201).json(await addConsent(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/customers/merge-candidates", requireErp, async (req, res) => { try { res.json(await mergeCandidates(db, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/customers/merge", requireErp, async (req:any, res) => { try { res.json(await executeMerge(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:orderId/customer", requireErp, async (req, res) => { try { res.json(await customerProjection(db, req.params.orderId, true)); } catch (err) { handleRouteError(err, res); } });
router.get("/invoices", requireErp, async (req, res) => { try { res.json(await listInvoices(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/invoices/:id", requireErp, async (req, res) => { try { res.json(await getInvoice(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/orders/:orderId/invoices", requireErp, async (req, res) => { try { res.json(await listInvoices(db, { ...req.query, orderId:req.params.orderId })); } catch (err) { handleRouteError(err, res); } });
router.get("/invoices/:id/events", requireErp, async (req, res) => { try { res.json({items: await getInvoiceEvents(db, req.params.id)}); } catch (err) { handleRouteError(err, res); } });
router.get("/finance/entries", requireErp, async (req, res) => { try { res.json(await listFinanceEntries(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/finance/summary", requireErp, async (req, res) => { try { res.json(await financeSummary(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/finance/orders/:orderId", requireErp, async (req, res) => { try { res.json({ summary: await adjustedFinancials(db, req.params.orderId), entries: await listFinanceEntries(db, { orderId:req.params.orderId }) }); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/sales/create", requireErp, async (req:any, res) => { try { res.status(201).json(await executeSalesCommand(db, req.erp.clientId, req.body, "CreateInternalSale")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/orders/:orderId/complete-sale", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "CompleteSale", req.params.orderId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/orders/:orderId/invoices/create", requireErp, async (req:any, res) => { try { res.status(201).json(await executeSalesCommand(db, req.erp.clientId, req.body, "CreateInvoice", req.params.orderId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/update", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "UpdateInvoice", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/issue", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "IssueInvoice", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/cancel", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "CancelInvoice", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/void", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "VoidInvoice", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/mark-paid", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "MarkInvoicePaid", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/lines/:lineId/update", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, { ...req.body, payload:{ ...(req.body?.payload??{}), lineId:req.params.lineId } }, "UpdateInvoiceLine", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/calculation-mode", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "SwitchInvoiceCalculationMode", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/recalculate", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "RecalculateInvoice", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/invoices/:invoiceId/refresh-seller-snapshot", requireErp, async (req:any, res) => { try { res.json(await executeSalesCommand(db, req.erp.clientId, req.body, "RefreshInvoiceSellerSnapshot", req.params.invoiceId)); } catch (err) { handleRouteError(err, res); } });
router.get("/invoices/:id/issue-readiness", requireErp, async (req, res) => { try { res.json(await getInvoiceIssueReadiness(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });

router.get("/company-profile", requireErp, async (_req, res) => { try { const profile = await getCompanyProfile(db); res.json(profile ?? { configured:false }); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/company-profile/update", requireErp, async (req:any, res) => { try { res.json(await upsertCompanyProfile(db, req.body?.payload ?? {})); } catch (err) { handleRouteError(err, res); } });

router.get("/suppliers", requireErp, async (req, res) => { try { res.json(await listSuppliers(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/suppliers/:id", requireErp, async (req, res) => { try { res.json(await (await import("../services/erpPurchasingBridge")).getSupplier(db, req.params.id, true)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/suppliers/create", requireErp, async (req:any, res) => { try { res.status(201).json(await executeSupplierCommand(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/suppliers/:supplierId/update", requireErp, async (req:any, res) => { try { res.json(await executeSupplierCommand(db, req.erp.clientId, req.body, req.params.supplierId)); } catch (err) { handleRouteError(err, res); } });
router.get("/purchases", requireErp, async (req, res) => { try { res.json(await listPurchases(db, req.query)); } catch (err) { handleRouteError(err, res); } });
router.get("/purchases/:id", requireErp, async (req, res) => { try { res.json(await getPurchase(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/purchases/:id/events", requireErp, async (req, res) => { try { res.json({ items: await getPurchaseEvents(db, req.params.id) }); } catch (err) { handleRouteError(err, res); } });
router.get("/purchases/:id/landed-cost", requireErp, async (req, res) => { try { res.json(await getPurchaseLandedCostSummary(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/products/:id/purchase-history", requireErp, async (req, res) => { try { res.json(await productPurchaseHistory(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/purchases/create", requireErp, async (req:any, res) => { try { res.status(201).json(await executePurchaseCommand(db, req.erp.clientId, req.body, "CreatePurchase")); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/purchases/:purchaseId/update", requireErp, async (req:any, res) => { try { res.json(await executePurchaseCommand(db, req.erp.clientId, req.body, "UpdatePurchase", req.params.purchaseId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/purchases/:purchaseId/allocate", requireErp, async (req:any, res) => { try { res.json(await executePurchaseCommand(db, req.erp.clientId, req.body, "AllocatePurchaseCosts", req.params.purchaseId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/purchases/:purchaseId/receive", requireErp, async (req:any, res) => { try { res.json(await executePurchaseCommand(db, req.erp.clientId, req.body, "ReceivePurchase", req.params.purchaseId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/purchases/:purchaseId/cancel", requireErp, async (req:any, res) => { try { res.json(await executePurchaseCommand(db, req.erp.clientId, req.body, "CancelPurchase", req.params.purchaseId)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/purchases/:purchaseId/mark-ordered", requireErp, async (req:any, res) => { try { res.json(await executePurchaseCommand(db, req.erp.clientId, req.body, "MarkPurchaseOrdered", req.params.purchaseId)); } catch (err) { handleRouteError(err, res); } });

// PHASE-2A invoice intake foundation: validate input and delegate to services/invoiceIntakes.ts. Multipart is parsed only
// after requireErp; the 5 MB limit is enforced again by the content guard in the use case.
router.get("/products/:id/cost-breakdown", requireErp, async (req, res) => { try { res.json({ breakdown: await getProductCostBreakdown(db, req.params.id) }); } catch (err) { handleRouteError(err, res); } });
router.post("/invoice-cost-sets", requireErp, async (req, res) => { try { res.status(201).json(await createInvoiceCostSet(db, createInvoiceCostSetSchema.parse(req.body ?? {}))); } catch (err) { handleRouteError(err, res); } });
router.get("/invoice-cost-sets", requireErp, async (req, res) => { try { res.json(await listInvoiceCostSets(db, invoiceCostSetListQuerySchema.parse(req.query))); } catch (err) { handleRouteError(err, res); } });
router.get("/invoice-cost-sets/:id", requireErp, async (req, res) => { try { res.json(await getInvoiceCostSet(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.post("/invoice-cost-sets/:id/cancel", requireErp, async (req, res) => { try { res.json(await cancelInvoiceCostSet(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.post("/ebay-statements/preview", requireErp, (req, res) => ebayStatementUpload.single("file")(req, res, (err: unknown) => {
  if (err instanceof multer.MulterError) return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "The report must be 5 MB or smaller" : "Invalid report upload" });
  if (err) return handleRouteError(err, res);
  try { res.json(previewEbayStatement(req.file?.buffer)); } catch (error) { handleRouteError(error, res); }
}));
router.post("/ebay-statements/import", requireErp, (req, res) => ebayStatementUpload.single("file")(req, res, async (err: unknown) => {
  if (err instanceof multer.MulterError) return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "The report must be 5 MB or smaller" : "Invalid report upload" });
  if (err) return handleRouteError(err, res);
  try { res.json(await importEbayStatement(db, req.file?.buffer)); } catch (error) { handleRouteError(error, res); }
}));
router.get("/ebay-statements/months", requireErp, async (_req, res) => { try { res.json({ months: await listEbayStatementMonths(db) }); } catch (err) { handleRouteError(err, res); } });
const reportSaleAction = z.discriminatedUnion("type", [z.object({ type: z.literal("confirm"), productId: z.string().trim().min(1) }), z.object({ type: z.literal("not_in_erp") })]);
router.get("/ebay-statements/sales", requireErp, async (_req, res) => { try { res.json(await previewEbayReportSales(db)); } catch (err) { handleRouteError(err, res); } });
router.post("/ebay-statements/sales/process", requireErp, async (_req, res) => { try { res.json(await processEbayReportSales(db)); } catch (err) { handleRouteError(err, res); } });
router.post("/ebay-statements/sales/:id/resolve", requireErp, async (req, res) => { try { res.json(await resolveEbayReportSale(db, String(req.params.id), reportSaleAction.parse(req.body))); } catch (err) { handleRouteError(err, res); } });
router.post("/invoice-cost-sets/:id/files", requireErp, (req, res, next) => invoiceUpload.single("file")(req, res, (err: unknown) => {
  if (err instanceof multer.MulterError) return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.code === "LIMIT_FILE_SIZE" ? INVOICE_FILE_SIZE_MESSAGE : "Invalid invoice upload" });
  if (err) return handleRouteError(err, res);
  next();
}), async (req: any, res) => {
  try {
    const { invoiceType } = invoiceIntakeUploadFieldsSchema.parse(req.body ?? {});
    if (!req.file) throw new BadRequestError("An invoice file is required");
    res.status(201).json(await addInvoiceIntakeFile(db, { costSetId: req.params.id, invoiceType, file: req.file }));
  } catch (err) { handleRouteError(err, res); }
});
router.post("/invoice-intakes/:id/cancel", requireErp, async (req, res) => { try { res.json(await cancelInvoiceIntake(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
// PHASE-2B: AI extraction and the admin review of one invoice intake.
router.post("/invoice-intakes/:id/extract", requireErp, async (req, res) => { try { res.json(await extractInvoiceIntake(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.post("/invoice-intakes/:id/review", requireErp, async (req, res) => { try { res.json(await reviewInvoiceIntake(db, req.params.id, invoiceIntakeReviewSchema.parse(req.body ?? {}))); } catch (err) { handleRouteError(err, res); } });
// PHASE-2C: official FX + bank debit, product selection, allocation preview and approve -> Draft purchase.
router.post("/invoice-intakes/:id/bank-debit", requireErp, async (req, res) => { try { res.json(await setInvoiceIntakeBankDebit(db, req.params.id, invoiceIntakeBankDebitSchema.parse(req.body ?? {}).bankDebitEur)); } catch (err) { handleRouteError(err, res); } });
router.get("/invoice-cost-sets/:id/product-candidates", requireErp, async (req, res) => { try { res.json(await listInvoiceCostSetProductCandidates(db, req.params.id, invoiceCostSetCandidatesQuerySchema.parse(req.query).q)); } catch (err) { handleRouteError(err, res); } });
router.put("/invoice-cost-sets/:id/products", requireErp, async (req, res) => { try { res.json(await setInvoiceCostSetProducts(db, req.params.id, invoiceCostSetProductsSchema.parse(req.body ?? {}).items)); } catch (err) { handleRouteError(err, res); } });
router.post("/invoice-cost-sets/:id/preview", requireErp, async (req, res) => { try { res.json(await previewInvoiceCostSetAllocation(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.post("/invoice-cost-sets/:id/approve", requireErp, async (req: any, res) => { try { res.json(await approveInvoiceCostSet(db, req.params.id, { clientId: req.erp.clientId })); } catch (err) { handleRouteError(err, res); } });
router.get("/invoice-intakes/:id/file", requireErp, async (req, res) => {
  try {
    const file = await getInvoiceIntakeFile(db, req.params.id);
    const stream = createReadStream(file.absolutePath);
    stream.once("open", () => {
      res.setHeader("Content-Type", file.mime);
      res.setHeader("Content-Disposition", `inline; filename="invoice-${req.params.id.replace(/[^A-Za-z0-9-]/g, "")}.${file.ext}"`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      stream.pipe(res);
    });
    stream.once("error", () => { if (res.headersSent) res.destroy(); else res.status(500).json({ error: "Internal server error" }); });
  } catch (err) { handleRouteError(err, res); }
});

router.get("/products", requireErp, async (req, res) => res.json(await listProductProjections(db, req.query)));
router.get("/products/by-erp-reference/:erpReferenceId", requireErp, async (req, res) => { const [p]=await db.select().from(products).where(eq(products.erpReferenceId, req.params.erpReferenceId)).limit(1); if(!p) return res.status(404).json({ error:"Product not found" }); res.json(await getProductProjection(db,p.id)); });
router.get("/products/:id", requireErp, async (req, res) => { const p=await getProductProjection(db, req.params.id); if(!p) return res.status(404).json({ error:"Product not found" }); res.json(p); });
router.get("/products/:id/availability", requireErp, async (req, res) => { const p=await getProductProjection(db, req.params.id); if(!p) return res.status(404).json({ error:"Product not found" }); res.json({ productId:p.centralProductId, physicalStock:p.physicalStock, reservedStock:0, reservedStockSupported:false, availableStock:p.availableStock }); });
router.get("/products/:id/movements", requireErp, async (req, res) => res.json({ items: await db.select().from(stockMovements).where(eq(stockMovements.productId, req.params.id)).orderBy(stockMovements.createdAt), readOnly:true }));
router.get("/products/:id/photos", requireErp, async (req, res) => res.json({ items: await db.select().from(productPhotos).where(eq(productPhotos.productId, req.params.id)).orderBy(productPhotos.sortOrder), readOnly:true }));
router.get("/categories", requireErp, async (_req, res) => res.json({ items: await db.select().from(categories).orderBy(categories.displayOrder, categories.name) }));
router.get("/collections", requireErp, async (_req, res) => res.json({ items: await db.select().from(collections).orderBy(collections.displayOrder, collections.name) }));
router.post("/products/identity-check", requireErp, async (req, res) => res.json(await identityCheck(db, req.body ?? {})));
router.get("/mapping/product-fields", requireErp, (_req, res) => res.json({ fields: PRODUCT_FIELD_MAPPING, excluded: [{ erpField:"imageDataUrl", currentSprintMode:"Deferred", notes:"Deferred to ProductPhoto migration; not silently dropped." }] }));
router.get("/sync/checkpoint", requireErp, async (_req, res) => res.json(await checkpoint(db)));
router.post("/sync/acknowledge", requireErp, async (req:any, res) => res.json(await acknowledge(db, req.erp.clientId, requestId(req), req.body?.checkpointToken, req.body?.safeMetadata)));
router.post("/commands/validate", requireErp, (req, res) => res.json(validateCommandEnvelope(req.body)));
router.post("/commands/products/create", requireErp, async (req:any, res) => { try { res.status(201).json(await executeCreateProduct(db, req.erp.clientId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/products/:productId/update", requireErp, async (req:any, res) => { try { res.json(await executeUpdateProduct(db, req.erp.clientId, req.params.productId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.post("/commands/products/:productId/adjust-stock", requireErp, async (req:any, res) => { try { res.json(await executeStockAdjustment(db, req.erp.clientId, req.params.productId, req.body)); } catch (err) { handleRouteError(err, res); } });
router.get("/products/:id/workspace", requireErp, async (req, res) => { try { res.json(await workspace(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/products/:id/barcode", requireErp, async (req, res) => { try { res.json(await barcode(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
router.get("/products/:id/label-data", requireErp, async (req, res) => { try { res.json(await labelData(db, req.params.id)); } catch (err) { handleRouteError(err, res); } });
// #472 daily-use parity: with fencing ON, ERP photo uploads go through the protected W2 owner (bounded disk staging,
// guarded claim, durable intent, copy-owned publication, intent-authorized commit). The ERP client is the actor
// ("erp:<clientId>"); an optional Idempotency-Key header gives a stable retry identity, and without it every request
// is a distinct upload (the established W2 server-identity contract; the legacy route had no retry identity at all).
// With fencing OFF the legacy route below is unchanged.
const erpProtectedPhotoUpload = createProductPhotoUploadHandler({
  assertProduct: (id) => getProductById(db, id),
  upload: async () => { throw new PhotoUploadError(503, "PHOTO_FENCING_WRITER_NOT_ADOPTED", "ERP photo upload requires the protected owner"); },
  fencedUpload: (command) => uploadFencedProductPhoto(db, command),
  actorId: (req: any) => (typeof req.erp?.clientId === "string" ? `erp:${req.erp.clientId}` : undefined),
  afterCommit: (req: any) => audit(db, req.erp.clientId, requestId(req), "ErpPhotoUpload", "Succeeded", { productId: req.params.id, protected: true }),
});
router.post("/products/:id/photos/upload", requireErp, (req, res, next) => (photoOwnershipFencingEnabled() ? erpProtectedPhotoUpload(req, res, next) : next()), upload.single("photo"), async (req:any, res) => { try { if (!req.file) return res.status(400).json({ error:"Photo file is required" }); res.status(201).json(await uploadProductPhoto(db, req.params.id, req.file, typeof req.body.altText === "string" ? req.body.altText : undefined)); await audit(db, req.erp.clientId, requestId(req), "ErpPhotoUpload", "Succeeded", { productId:req.params.id }); } catch (err) { handleRouteError(err, res); } });
router.patch("/products/:id/photos/:photoId", requireErp, async (req:any, res) => { try { const out=await updateProductPhoto(db, req.params.id, req.params.photoId, typeof req.body.altText === "string" ? req.body.altText : undefined); await audit(db, req.erp.clientId, requestId(req), "ErpPhotoUpdate", "Succeeded", { productId:req.params.id, photoId:req.params.photoId }); res.json(out); } catch (err) { handleRouteError(err, res); } });
router.post("/products/:id/photos/:photoId/primary", requireErp, async (req:any, res) => { try { const out=await setPrimaryProductPhoto(db, req.params.id, req.params.photoId); await audit(db, req.erp.clientId, requestId(req), "ErpPhotoPrimary", "Succeeded", { productId:req.params.id, photoId:req.params.photoId }); res.json(out); } catch (err) { handleRouteError(err, res); } });
router.post("/products/:id/photos/reorder", requireErp, async (req:any, res) => { try { const out=await reorderProductPhotos(db, req.params.id, req.body.photoIds); await audit(db, req.erp.clientId, requestId(req), "ErpPhotoReorder", "Succeeded", { productId:req.params.id, count:req.body.photoIds?.length }); res.json(out); } catch (err) { handleRouteError(err, res); } });
router.delete("/products/:id/photos/:photoId", requireErp, async (req:any, res) => { try { const out=await deleteProductPhoto(db, req.params.id, req.params.photoId); await audit(db, req.erp.clientId, requestId(req), "ErpPhotoDelete", "Succeeded", { productId:req.params.id, photoId:req.params.photoId }); res.json(out); } catch (err) { handleRouteError(err, res); } });

// ADMIN SESSION ONLY: erpRouter is mounted before the global requireAuth, so this route enforces it itself.
router.get("/admin/overview", requireAdminSession, requirePermission("system.admin"), async (_req, res) => { try { res.json({ writeCapabilities:["CreateProduct","UpdateProduct","AdjustStock","CreateSupplier","UpdateSupplier","CreatePurchase","UpdatePurchase","AllocatePurchaseCosts","ReceivePurchase","CancelPurchase"], recentCommandExecutions: await db.select().from((await import("../db/schema")).erpCommandExecutions).orderBy((await import("../db/schema")).erpCommandExecutions.createdAt).limit(20), version: versionInfo(), health: await health(db), capabilities: capabilities(), clients: await db.select({ id:erpIntegrationClients.id, name:erpIntegrationClients.name, keyVersion:erpIntegrationClients.keyVersion, isActive:erpIntegrationClients.isActive, lastSeenAt:erpIntegrationClients.lastSeenAt, lastClientVersion:erpIntegrationClients.lastClientVersion }).from(erpIntegrationClients), checkpoints: await db.select().from(erpSyncCheckpoints).orderBy(erpSyncCheckpoints.createdAt).limit(10), audit: await db.select().from(erpIntegrationAudit).orderBy(erpIntegrationAudit.createdAt).limit(20), mappingSummary: PRODUCT_FIELD_MAPPING }); } catch (err) { handleRouteError(err, res); } });
export default router;
