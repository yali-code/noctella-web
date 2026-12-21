import { ProductStatus, ProductType, categoryHierarchy, categorySubtreeIds } from "@noctella/shared";
import type { DbClient } from "../db/client";
import { NotFoundError } from "./errors";
import type { PublicProductListQuery } from "../validation/publicCatalog";
import type { PublicWishlistResolutionInput } from "../validation/wishlistResolution";
import { createProductReadServiceContextForDb } from "../repositories/product-read/factory";
import type { CategoryReadProjection, CollectionReadProjection, ProductListProjection, ProductReadServiceContext, ProductReadListQuery } from "../repositories/product-read/types";

/**
 * Customer-safe product shape. Deliberately excludes internal/ERP-only
 * fields: sku, purchaseCost, purchaseCurrency, internalNotes,
 * erpReferenceId, and all eBay/Etsy/WooCommerce marketplace fields.
 */
export interface PublicProduct {
  id: string;
  slug: string;
  title: string;
  type: ProductType;
  shortDescription?: string;
  description?: string;
  productStory?: string;
  brand?: string;
  model?: string;
  manufacturer?: string;
  countryOfOrigin?: string;
  period?: string;
  materials?: string;
  lengthValue?: number;
  widthValue?: number;
  heightValue?: number;
  dimensionUnit?: string;
  weightValue?: number;
  weightUnit?: string;
  condition?: string;
  conditionDescription?: string;
  priceEur: number;
  priceUsd?: number;
  videoUrl?: string;
  shippingNote?: string;
  customsWarning: boolean;
  isFeatured: boolean;
  allowMakeOffer: boolean;
  allowCashOnDelivery: boolean;
  status: ProductStatus;
  categoryId?: string;
  categoryName?: string;
  categorySlug?: string;
  collectionId?: string;
  collectionName?: string;
  collectionSlug?: string;
  seoTitle?: string;
  metaDescription?: string;
  photos: Array<{ id: string; url: string; thumbnailUrl?: string; altText?: string; sortOrder: number; isPrimary: boolean }>;
  images: Array<{ id: string; url: string; thumbnailUrl?: string; altText?: string; sortOrder: number; isPrimary: boolean }>;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCategory {
  parentId?: string;
  displayOrder: number;
  id: string;
  name: string;
  slug: string;
  description?: string;
  displayImageUrl?: string;
  seoTitle?: string;
  metaDescription?: string;
}

export interface PublicCategoryDetail extends PublicCategory {
  ancestors: PublicCategory[];
  children: PublicCategory[];
}

export interface PublicCollection {
  id: string;
  name: string;
  slug: string;
  description?: string;
  coverImageUrl?: string;
  seoTitle?: string;
  metaDescription?: string;
}

function toPublicCategory(row: CategoryReadProjection): PublicCategory {
  return {
    parentId: row.parentId ?? undefined,
    displayOrder: row.displayOrder,
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? undefined,
    displayImageUrl: row.displayImageUrl ?? undefined,
    seoTitle: row.seoTitle ?? undefined,
    metaDescription: row.metaDescription ?? undefined,
  };
}

function toPublicCollection(row: CollectionReadProjection): PublicCollection {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? undefined,
    coverImageUrl: row.coverImageUrl ?? undefined,
    seoTitle: row.seoTitle ?? undefined,
    metaDescription: row.metaDescription ?? undefined,
  };
}

async function toPublicProduct(
  db: DbClient,
  row: ProductListProjection,
  context: ProductReadServiceContext,
  categoryLookup: ReadonlyMap<string, CategoryReadProjection>,
): Promise<PublicProduct> {
  context ??= createProductReadServiceContextForDb(db);
  const photos = await context.repositories.photos.listPubliclyVisibleByProduct(row.id);
  const images = await context.repositories.photos.listLegacyCompatibleByProduct(row.id);
  const cat = row.categoryId ? categoryLookup.get(row.categoryId) : undefined;
  const col = row.collectionId ? await context.repositories.collections.getById(row.collectionId) : undefined;
  return {
    id: row.id, slug: row.slug, title: row.wooProductName ?? row.title, type: row.type as ProductType, shortDescription: row.wooShortDescription ?? undefined, description: row.wooLongDescription ?? row.description ?? undefined, productStory: row.productStory ?? undefined, brand: row.brand ?? undefined, model: row.model ?? undefined, manufacturer: row.manufacturer ?? undefined, countryOfOrigin: row.countryOfOrigin ?? undefined, period: row.period ?? undefined, materials: row.materials ?? undefined, lengthValue: row.lengthValue ?? undefined, widthValue: row.widthValue ?? undefined, heightValue: row.heightValue ?? undefined, dimensionUnit: row.dimensionUnit ?? undefined, weightValue: row.weightValue ?? undefined, weightUnit: row.weightUnit ?? undefined, condition: row.condition ?? undefined, conditionDescription: row.conditionDescription ?? undefined, /* Sprint 137: non-null assertion is safe because public rows are either currently Published
       or were previously publishable and are now preserved as archival Sold products. The
       publishing gate guarantees wooListingPriceEur ?? priceEur for both lifecycle states. */
    priceEur: (row.wooListingPriceEur ?? row.priceEur)!, priceUsd: row.priceUsd ?? undefined, videoUrl: row.videoUrl ?? undefined, shippingNote: row.shippingNote ?? undefined, customsWarning: row.customsWarning, isFeatured: row.isFeatured, allowMakeOffer: row.allowMakeOffer, allowCashOnDelivery: row.allowCashOnDelivery, status: row.status as ProductStatus, categoryId: row.categoryId ?? undefined, categoryName: cat?.name, categorySlug: cat?.slug, collectionId: row.collectionId ?? undefined, collectionName: col?.name, collectionSlug: col?.slug, seoTitle: row.wooSeoTitle ?? row.seoTitle ?? undefined, metaDescription: row.wooMetaDescription ?? row.metaDescription ?? undefined,
    photos: photos.map((photo) => ({ id: photo.id, url: photo.url, thumbnailUrl: photo.thumbnailUrl ?? undefined, altText: photo.altText ?? undefined, sortOrder: photo.sortOrder, isPrimary: Boolean(photo.isPrimary) })),
    images: images.map((img) => ({ id: img.id, url: img.url, thumbnailUrl: img.thumbnailUrl ?? undefined, altText: img.altText ?? undefined, sortOrder: img.sortOrder, isPrimary: Boolean(img.isPrimary) })),
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export async function listPublicProducts(db: DbClient, query: PublicProductListQuery, context?: ProductReadServiceContext) {
  const q: ProductReadListQuery = { ...query, published: true };
  context ??= createProductReadServiceContextForDb(db);
  const hierarchy = categoryHierarchy(await context.repositories.categories.listPublic(), { publicOnly: true });
  const categoryLookup = new Map(hierarchy.map(entry => [entry.category.id, entry.category]));
  if (query.categorySlug) {
    const root = hierarchy.find(entry => entry.category.slug === query.categorySlug);
    q.categoryIds = root ? categorySubtreeIds(hierarchy, root.category.id) : [];
    delete q.categorySlug;
  }
  const rows = await context.repositories.products.list(q);
  const total = await context.repositories.products.count(q);
  const items = await Promise.all(rows.map((row) => toPublicProduct(db, row, context, categoryLookup)));
  return { items, total, page: query.page, pageSize: query.pageSize };
}

export async function resolvePublicWishlistProducts(
  db: DbClient,
  input: PublicWishlistResolutionInput,
  context: ProductReadServiceContext = createProductReadServiceContextForDb(db),
): Promise<{ items: PublicProduct[] }> {
  const seen = new Set<string>();
  const ids = input.ids.filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const categoryLookup = await publicCategoryLookup(context);
  const items: PublicProduct[] = [];
  for (const id of ids) {
    const row = await context.repositories.products.getById(id);
    if (!row || row.status !== ProductStatus.Published || row.salePausedAt) continue;
    items.push(await toPublicProduct(db, row, context, categoryLookup));
  }
  return { items };
}

export async function getPublicProductBySlug(db: DbClient, slug: string, context?: ProductReadServiceContext): Promise<PublicProduct> {
  context ??= createProductReadServiceContextForDb(db);
  const row = await context.repositories.products.getBySlug(slug);
  const isActive = row?.status === ProductStatus.Published && !row.salePausedAt;
  const isArchivalSold = row?.status === ProductStatus.Sold && row.showInArchiveAfterSale;
  if (!row || (!isActive && !isArchivalSold)) throw new NotFoundError("Product not found");
  return toPublicProduct(db, row, context, await publicCategoryLookup(context));
}

/** Related products: same category, published, excluding the given product, most recent first. */
export async function listRelatedProducts(
  db: DbClient,
  productId: string,
  categoryId: string | undefined,
  limit = 4,
  context?: ProductReadServiceContext,
): Promise<PublicProduct[]> {
  if (!categoryId) return [];
  context ??= createProductReadServiceContextForDb(db);
  const categoryLookup = await publicCategoryLookup(context);
  const rows = await context.repositories.products.list({ published: true, categoryId, excludeId: productId, sort: "newest", pageSize: limit });
  return Promise.all(rows.map((row) => toPublicProduct(db, row, context, categoryLookup)));
}

/** Archive / Sold Gallery: Sold status AND showInArchiveAfterSale true. */
export async function listArchiveProducts(db: DbClient, query: { page: number; pageSize: number }, context?: ProductReadServiceContext) {
  context ??= createProductReadServiceContextForDb(db);
  const categoryLookup = await publicCategoryLookup(context);
  const archiveQuery = { ...query, status: ProductStatus.Sold, showInArchiveAfterSale: true };
  const total = await context.repositories.products.count(archiveQuery);
  const rows = await context.repositories.products.list(archiveQuery);
  const items = await Promise.all(rows.map((row) => toPublicProduct(db, row, context, categoryLookup)));
  return { items, total, page: query.page, pageSize: query.pageSize };
}

async function publicCategoryLookup(context: ProductReadServiceContext) {
  const visible = categoryHierarchy(await context.repositories.categories.listPublic(), { publicOnly: true });
  return new Map(visible.map(entry => [entry.category.id, entry.category]));
}

export async function listPublicCategories(db: DbClient, context?: ProductReadServiceContext): Promise<PublicCategory[]> {
  context ??= createProductReadServiceContextForDb(db);
  return [...(await publicCategoryLookup(context)).values()].map(toPublicCategory);
}

export async function getPublicCategoryBySlug(db: DbClient, slug: string, context?: ProductReadServiceContext): Promise<PublicCategoryDetail> {
  context ??= createProductReadServiceContextForDb(db);
  const lookup = await publicCategoryLookup(context);
  const row = [...lookup.values()].find(category => category.slug === slug);
  if (!row) throw new NotFoundError("Category not found");
  const ancestors: PublicCategory[] = [];
  let parent = row.parentId ? lookup.get(row.parentId) : undefined;
  while (parent) {
    ancestors.unshift(toPublicCategory(parent));
    parent = parent.parentId ? lookup.get(parent.parentId) : undefined;
  }
  return { ...toPublicCategory(row), ancestors, children: [...lookup.values()].filter(category => category.parentId === row.id).map(toPublicCategory) };
}

export async function listPublicCollections(db: DbClient, context?: ProductReadServiceContext): Promise<PublicCollection[]> {
  context ??= createProductReadServiceContextForDb(db);
  const rows = await context.repositories.collections.listPublic();
  return rows.map(toPublicCollection);
}

export async function getPublicCollectionBySlug(db: DbClient, slug: string, context?: ProductReadServiceContext): Promise<PublicCollection> {
  context ??= createProductReadServiceContextForDb(db);
  const row = await context.repositories.collections.getBySlug(slug);
  if (!row || !row.isActive) throw new NotFoundError("Collection not found");
  return toPublicCollection(row);
}
