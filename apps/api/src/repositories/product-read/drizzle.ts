import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, isNull, like, ne, notExists, or, sql } from "drizzle-orm";
import { ProductStatus, PublishJobStatus } from "@noctella/shared";
import type { ProductBreakdownDimension, ProductReadListQuery, ProductReadRepositoryBundle } from "./types";

const MAX_PAGE_SIZE = 100;
const pageSize = (q: ProductReadListQuery = {}) => Math.min(Math.max(Number(q.pageSize ?? q.limit ?? 25), 1), MAX_PAGE_SIZE);
const offset = (q: ProductReadListQuery = {}) => q.offset ?? ((Math.max(Number(q.page ?? 1), 1) - 1) * pageSize(q));
const searchTerm = (s?: string) => s?.trim().replace(/[%_]/g, "\\$&");
/** Sprint 139: Pending Publish is a Draft-or-Approved-and-not-yet-terminal operational view - never a persisted status. */
const PENDING_PUBLISH_STATUSES: string[] = [ProductStatus.Draft, ProductStatus.Approved];

export function createDrizzleProductReadRepositories(db: any, schema: any, dialect: "sqlite" | "postgres"): ProductReadRepositoryBundle {
  const { products, categories, collections, productPhotos, productImages, aiProductIntakes, publishJobs } = schema;
  const contains = (col: any, value: string) => dialect === "postgres" ? ilike(col, `%${value}%`) : like(sql`lower(${col})`, `%${value.toLowerCase()}%`);
  const storedBoolean = (value: boolean) => dialect === "postgres" ? Number(value) : value;
  const numericFields = ["lengthValue","widthValue","heightValue","weightValue","purchaseCost","priceEur","priceUsd","minOfferPrice","ebayListingPriceEur","etsyListingPriceEur","wooListingPriceEur"];
  const booleanFields = ["customsWarning", "isFeatured", "allowMakeOffer", "allowCashOnDelivery", "showInArchiveAfterSale"];
  const timestampFields = ["salePausedAt", "createdAt", "updatedAt"];
  const normalizeTimestamp = (value: unknown) => value instanceof Date ? value.toISOString() : value;
  const mapProduct = (row: any) => { if (!row) return row; const copy = { ...row }; for (const key of numericFields) if (copy[key] != null) copy[key] = Number(copy[key]); for (const key of booleanFields) copy[key] = Boolean(copy[key]); for (const key of timestampFields) copy[key] = normalizeTimestamp(copy[key]); return copy; };
  const mapCategory = (row: any) => row ? { ...row, isActive: Boolean(row.isActive), createdAt: normalizeTimestamp(row.createdAt), updatedAt: normalizeTimestamp(row.updatedAt) } : row;
  const mapCollection = (row: any) => row ? { ...row, isActive: Boolean(row.isActive), createdAt: normalizeTimestamp(row.createdAt), updatedAt: normalizeTimestamp(row.updatedAt) } : row;
  const mapPhoto = (row: any) => row ? { ...row, isPrimary: Boolean(row.isPrimary), processingUpdatedAt: normalizeTimestamp(row.processingUpdatedAt), createdAt: normalizeTimestamp(row.createdAt), updatedAt: normalizeTimestamp(row.updatedAt) } : row;
  const productWhere = async (q: ProductReadListQuery = {}) => {
    const filters: any[] = [];
    if (q.search) { const s = searchTerm(q.search); if (s) filters.push(or(contains(products.title, s), contains(products.sku, s), contains(products.description, s), contains(products.wooProductName, s))); }
    if (q.status) filters.push(eq(products.status, q.status));
    if (q.type) filters.push(eq(products.type, q.type));
    if (q.categoryId) filters.push(eq(products.categoryId, q.categoryId));
    if (q.categoryIds) filters.push(inArray(products.categoryId, q.categoryIds));
    if (q.collectionId) filters.push(eq(products.collectionId, q.collectionId));
    if (q.published) filters.push(eq(products.status, "published"),isNull(products.salePausedAt));
    if (q.isFeatured !== undefined) filters.push(eq(products.isFeatured, storedBoolean(q.isFeatured)));
    if (q.showInArchiveAfterSale !== undefined) filters.push(eq(products.showInArchiveAfterSale, storedBoolean(q.showInArchiveAfterSale)));
    if (q.excludeId) filters.push(ne(products.id, q.excludeId));
    if (q.updatedSince) filters.push(gt(products.updatedAt, dialect === "postgres" ? new Date(q.updatedSince) : q.updatedSince));
    if (q.categorySlug) { const c = await categoriesRepo.getBySlug(q.categorySlug); filters.push(eq(products.categoryId, c?.id ?? "__no_match__")); }
    if (q.collectionSlug) { const c = await collectionsRepo.getBySlug(q.collectionSlug); filters.push(eq(products.collectionId, c?.id ?? "__no_match__")); }
    return filters.length ? and(...filters) : undefined;
  };
  /**
   * Sprint 139: Pending Publish eligibility - genuinely Stock-Accepted Products, not merely
   * arbitrary Drafts. Provenance is an inner join against ai_product_intakes on
   * resultProductId = products.id with a non-null appliedAt (the discovered authoritative Stock
   * Accepted timestamp source); ai_product_intakes.resultProductId is unique, so this join can
   * never produce more than one row per Product. status is restricted to Draft/Approved (never
   * Published/Archived/Sold/Reserved/Returned) - the same eligibility used by both the queue list
   * and its count, so the two can never disagree.
   *
   * Sprint 142: Pending Publish now additionally means "never yet successfully published to ANY
   * supported channel" - not merely "not yet Noctella-Web-published" (Product.status alone cannot
   * represent this, since eBay/Etsy success never touches it - see Sprint 141 Discovery/Architecture
   * Review). The correlated `notExists` subquery below is the uniform, already-durable evidence for
   * that: a Succeeded PublishJob exists regardless of channel (including Noctella Web, which has no
   * ExternalListing at all). A correlated NOT EXISTS is required rather than a join, since
   * publish_jobs.product_id has no per-product uniqueness (unlike ai_product_intakes.resultProductId
   * above) - a Product can have multiple historical publish_jobs rows, and a plain join against it
   * would multiply/duplicate the outer Product row. Only Succeeded excludes: Failed/RetryPending/
   * Processing publish_jobs rows never count as "published", so the Product correctly remains
   * eligible. A later ended/inactive ExternalListing does not undo a historical Succeeded
   * publish_jobs row - "ever published" is a permanent fact once true, deliberately distinct from
   * "currently has an active external listing" (relisting/delisting is a separate, out-of-scope
   * concern - see Sprint 142 Architecture Review).
   */
  const pendingPublishWhere = (q: ProductReadListQuery = {}) => {
    const filters: any[] = [
      inArray(products.status, PENDING_PUBLISH_STATUSES),
      isNotNull(aiProductIntakes.appliedAt),
      notExists(
        db
          .select({ id: publishJobs.id })
          .from(publishJobs)
          .where(and(eq(publishJobs.productId, products.id), eq(publishJobs.status, PublishJobStatus.Succeeded))),
      ),
    ];
    if (q.search) { const s = searchTerm(q.search); if (s) filters.push(or(contains(products.title, s), contains(products.sku, s))); }
    if (q.categoryId) filters.push(eq(products.categoryId, q.categoryId));
    return and(...filters);
  };
  const breakdownColumns: Record<ProductBreakdownDimension, any> = { category: products.categoryId, brand: products.brand, condition: products.condition, workflowStatus: products.status };
  const order = (q: ProductReadListQuery = {}) => {
    if (q.sort === "sku_asc") return [asc(products.sku), asc(products.id)];
    if (q.sort === "price_asc") return [asc(sql`coalesce(${products.wooListingPriceEur}, ${products.priceEur})`), asc(products.id)];
    if (q.sort === "price_desc") return [desc(sql`coalesce(${products.wooListingPriceEur}, ${products.priceEur})`), asc(products.id)];
    if (q.sort === "title_asc") return [asc(sql`coalesce(${products.wooProductName}, ${products.title})`), asc(products.id)];
    if (q.sort === "newest") return [desc(products.createdAt), asc(products.id)];
    return [desc(products.updatedAt), asc(products.id)];
  };
  const productsRepo = {
    getById: async (id: string) => mapProduct((await db.select().from(products).where(eq(products.id, id)).limit(1))[0]),
    getBySlug: async (slug: string) => mapProduct((await db.select().from(products).where(eq(products.slug, slug)).limit(1))[0]),
    getBySku: async (sku: string) => mapProduct((await db.select().from(products).where(eq(products.sku, sku)).limit(1))[0]),
    getByErpReference: async (erpReferenceId: string) => mapProduct((await db.select().from(products).where(eq(products.erpReferenceId, erpReferenceId)).limit(1))[0]),
    getByNoctellaId: async (id: string) => productsRepo.getById(id),
    list: async (q: ProductReadListQuery = {}) => (await db.select().from(products).where(await productWhere(q)).orderBy(...order(q)).limit(pageSize(q)).offset(offset(q))).map(mapProduct),
    listForExport: async (q: ProductReadListQuery = {}) => (await db.select().from(products).where(await productWhere(q)).orderBy(...order(q)).limit(Number(q.limit ?? MAX_PAGE_SIZE)).offset(q.offset ?? 0)).map(mapProduct),
    breakdownByDimension: async (dimension: ProductBreakdownDimension) => { const key = sql<string>`coalesce(${breakdownColumns[dimension]}, 'Unknown')`; return db.select({ key, productCount: sql<number>`count(*)`, stockQuantity: sql<number>`sum(${products.stockQuantity})`, inventoryValue: sql<number>`sum(${products.priceEur} * ${products.stockQuantity})` }).from(products).groupBy(key).orderBy(asc(key)); },
    search: async (query: string, q: ProductReadListQuery = {}) => productsRepo.list({ ...q, search: query }),
    count: async (q: ProductReadListQuery = {}) => Number((await db.select({ total: sql<number>`count(*)` }).from(products).where(await productWhere(q)))[0]?.total ?? 0),
    listUpdatedSince: async (updatedSince: string, q: ProductReadListQuery = {}) => productsRepo.list({ ...q, updatedSince }),
    listByCategory: async (categoryId: string, q: ProductReadListQuery = {}) => productsRepo.list({ ...q, categoryId }),
    listByCollection: async (collectionId: string, q: ProductReadListQuery = {}) => productsRepo.list({ ...q, collectionId }),
    listByStatus: async (status: string, q: ProductReadListQuery = {}) => productsRepo.list({ ...q, status }),
    listPublished: async (q: ProductReadListQuery = {}) => productsRepo.list({ ...q, published: true }),
    getAvailabilityProjection: async (productId: string) => { const p = await productsRepo.getById(productId); return p ? { productId, physicalStock: p.stockQuantity, reservedStock: 0, reservedStockSupported: false, availableStock: p.stockQuantity, availableQuantity: p.stockQuantity } : undefined; },
    getWorkspaceReadProjection: async (productId: string) => productsRepo.getById(productId),
    listPendingPublish: async (q: ProductReadListQuery = {}) => db
      .select({ id: products.id, title: products.title, stockAcceptedAt: aiProductIntakes.appliedAt })
      .from(products)
      .innerJoin(aiProductIntakes, eq(aiProductIntakes.resultProductId, products.id))
      .where(pendingPublishWhere(q))
      .orderBy(desc(aiProductIntakes.appliedAt), asc(products.id))
      .limit(pageSize(q))
      .offset(offset(q)),
    countPendingPublish: async (q: ProductReadListQuery = {}) => Number((await db
      .select({ total: sql<number>`count(*)` })
      .from(products)
      .innerJoin(aiProductIntakes, eq(aiProductIntakes.resultProductId, products.id))
      .where(pendingPublishWhere(q)))[0]?.total ?? 0),
  };
  const categoriesRepo = {
    getById: async (id: string) => mapCategory((await db.select().from(categories).where(eq(categories.id, id)).limit(1))[0]),
    getBySlug: async (slug: string) => mapCategory((await db.select().from(categories).where(eq(categories.slug, slug)).limit(1))[0]),
    list: async (q: any = {}) => (await db.select().from(categories).where(q.includeInactive ? undefined : eq(categories.isActive, storedBoolean(true))).orderBy(asc(categories.displayOrder), asc(categories.id)).limit(pageSize(q)).offset(offset(q))).map(mapCategory),
    count: async (q: any = {}) => Number((await db.select({ total: sql<number>`count(*)` }).from(categories).where(q.includeInactive ? undefined : eq(categories.isActive, storedBoolean(true))))[0]?.total ?? 0),
    listWithProductCounts: async () => db.select({ category: categories, productCount: sql<number>`count(${products.id})` }).from(categories).leftJoin(products, eq(products.categoryId, categories.id)).groupBy(categories.id).orderBy(asc(categories.displayOrder), asc(categories.id)),
    listPublic: async () => (await db.select().from(categories).where(eq(categories.isActive, storedBoolean(true))).orderBy(asc(categories.displayOrder), asc(categories.id))).map(mapCategory),
  };
  const collectionsRepo = {
    getById: async (id: string) => mapCollection((await db.select().from(collections).where(eq(collections.id, id)).limit(1))[0]),
    getBySlug: async (slug: string) => mapCollection((await db.select().from(collections).where(eq(collections.slug, slug)).limit(1))[0]),
    list: async (q: any = {}) => (await db.select().from(collections).where(q.includeInactive ? undefined : eq(collections.isActive, storedBoolean(true))).orderBy(asc(collections.displayOrder), asc(collections.id)).limit(pageSize(q)).offset(offset(q))).map(mapCollection),
    count: async (q: any = {}) => Number((await db.select({ total: sql<number>`count(*)` }).from(collections).where(q.includeInactive ? undefined : eq(collections.isActive, storedBoolean(true))))[0]?.total ?? 0),
    listWithProductCounts: async () => db.select({ collection: collections, productCount: sql<number>`count(${products.id})` }).from(collections).leftJoin(products, eq(products.collectionId, collections.id)).groupBy(collections.id).orderBy(asc(collections.displayOrder), asc(collections.id)),
    listPublic: async () => (await db.select().from(collections).where(eq(collections.isActive, storedBoolean(true))).orderBy(asc(collections.displayOrder), asc(collections.id))).map(mapCollection),
  };
  const photosRepo = {
    getById: async (id: string) => mapPhoto((await db.select().from(productPhotos).where(eq(productPhotos.id, id)).limit(1))[0]),
    listByProduct: async (productId: string) => (await db.select().from(productPhotos).where(eq(productPhotos.productId, productId)).orderBy(asc(productPhotos.sortOrder), asc(productPhotos.id))).map(mapPhoto),
    getPrimaryByProduct: async (productId: string) => mapPhoto((await db.select().from(productPhotos).where(eq(productPhotos.productId, productId)).orderBy(desc(productPhotos.isPrimary), asc(productPhotos.sortOrder), asc(productPhotos.id)).limit(1))[0]),
    countByProduct: async (productId: string) => Number((await db.select({ total: sql<number>`count(*)` }).from(productPhotos).where(eq(productPhotos.productId, productId)))[0]?.total ?? 0),
    listReadyByProduct: async (productId: string) => (await db.select().from(productPhotos).where(and(eq(productPhotos.productId, productId), eq(productPhotos.processingStatus, "Ready"))).orderBy(asc(productPhotos.sortOrder), asc(productPhotos.id))).map(mapPhoto),
    // Sprint 85: the strict "Ready" gate above is correct for outbox/promotion-specific logic,
    // but LocalPhotoStorage (the only storage backend implemented today) fully writes and awaits
    // the photo file to disk before the ProductPhoto row is ever inserted (see
    // services/products.ts's uploadProductPhoto - storage.saveProductPhoto() completes before the
    // INSERT). "Processing" therefore already refers to a fully-written, publicly-servable file
    // for this backend - it is not a real in-flight-upload risk, only an audit/promotion-tracking
    // state waiting on the hourly outbox sweep. Gating public/Admin-list visibility on that sweep
    // made photos invisible for up to an hour, or permanently if the promotion event is
    // dead-lettered, even though the file was safe to serve the whole time. "Failed" is excluded
    // because it is the model's genuine negative signal (promotion could not confirm the file).
    // This visibility policy must be reconsidered before a genuinely asynchronous remote-storage
    // backend (e.g. S3) is introduced, where "Processing" could mean the file is not yet present.
    listPubliclyVisibleByProduct: async (productId: string) => (await db.select().from(productPhotos).where(and(eq(productPhotos.productId, productId), or(eq(productPhotos.processingStatus, "Ready"), eq(productPhotos.processingStatus, "Processing")))).orderBy(desc(productPhotos.isPrimary), asc(productPhotos.sortOrder), asc(productPhotos.id))).map(mapPhoto),
    listAdminByProduct: async (productId: string) => photosRepo.listByProduct(productId),
    listLegacyCompatibleByProduct: async (productId: string) => { const photos = await photosRepo.listPubliclyVisibleByProduct(productId); return photos.length ? photos : db.select().from(productImages).where(eq(productImages.productId, productId)).orderBy(asc(productImages.sortOrder), asc(productImages.id)); },
  };
  return { products: productsRepo, categories: categoriesRepo, collections: collectionsRepo, photos: photosRepo };
}
