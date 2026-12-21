export type ProductReadListQuery = { page?: number; pageSize?: number; limit?: number; offset?: number; search?: string; status?: string; type?: string; categoryId?: string; categoryIds?: string[]; collectionId?: string; categorySlug?: string; collectionSlug?: string; published?: boolean; isFeatured?: boolean; showInArchiveAfterSale?: boolean; excludeId?: string; updatedSince?: string; sort?: string };

type Nullable<T> = T | null;
export type ProductBaseReadProjection = {
  id: string; erpReferenceId: Nullable<string>; sku: string; title: string; slug: string; type: string; status: string; salePausedAt: Nullable<string>;
  categoryId: Nullable<string>; collectionId: Nullable<string>; brand: Nullable<string>; model: Nullable<string>;
  manufacturer: Nullable<string>; countryOfOrigin: Nullable<string>; period: Nullable<string>; materials: Nullable<string>;
  description: Nullable<string>; productStory: Nullable<string>; condition: Nullable<string>; conditionDescription: Nullable<string>;
  lengthValue: Nullable<number>; widthValue: Nullable<number>; heightValue: Nullable<number>; dimensionUnit: Nullable<string>;
  weightValue: Nullable<number>; weightUnit: Nullable<string>; stockQuantity: number; lotItemCount: Nullable<number>;
  purchaseCost: Nullable<number>; purchaseCurrency: Nullable<string>; internalNotes: Nullable<string>; priceEur: number;
  priceUsd: Nullable<number>; minOfferPrice: Nullable<number>; videoUrl: Nullable<string>; shippingProfile: Nullable<string>;
  shippingNote: Nullable<string>; customsWarning: boolean; seoTitle: Nullable<string>; metaDescription: Nullable<string>;
  keywords: Nullable<string>; isFeatured: boolean; allowMakeOffer: boolean; allowCashOnDelivery: boolean; showInArchiveAfterSale: boolean;
  ebayTitle: Nullable<string>; ebaySubtitle: Nullable<string>; ebayDescription: Nullable<string>; ebayConditionDescription: Nullable<string>;
  ebayCategory: Nullable<string>; ebayItemSpecifics: Nullable<string>; ebayListingPriceEur: Nullable<number>; ebayListingStatus: Nullable<string>;
  etsyTitle: Nullable<string>; etsyDescription: Nullable<string>; etsyTags: Nullable<string>; etsyMaterials: Nullable<string>;
  etsyStyle: Nullable<string>; etsyOccasion: Nullable<string>; etsyListingPriceEur: Nullable<number>; etsyListingStatus: Nullable<string>;
  // Etsy listing form parity (Phase 1) - nullable columns (NULL = not provided / legacy product).
  etsyTaxonomyId: Nullable<string>; etsyShopSectionId: Nullable<string>; etsyQuantity: Nullable<number>; etsySku: Nullable<string>;
  etsyWhoMade: Nullable<string>; etsyIsSupply: Nullable<boolean>; etsyWhenMade: Nullable<string>; etsyVintageYear: Nullable<number>;
  etsyShippingProfileId: Nullable<string>; etsyProcessingProfileId: Nullable<string>; etsyReturnPolicyId: Nullable<string>;
  etsyRenewalOption: Nullable<string>; etsyFeatured: Nullable<boolean>; etsyAdsOptIn: Nullable<boolean>; etsyRestockRequests: Nullable<boolean>;
  etsyGpsrManufacturerName: Nullable<string>; etsyGpsrManufacturerAddress: Nullable<string>; etsyGpsrManufacturerContact: Nullable<string>;
  etsyGpsrResponsiblePersonName: Nullable<string>; etsyGpsrResponsiblePersonAddress: Nullable<string>; etsyGpsrResponsiblePersonContact: Nullable<string>;
  etsyGpsrSafetyInformation: Nullable<string>; etsyConsumerGuaranteeInfo: Nullable<string>;
  wooProductName: Nullable<string>; wooShortDescription: Nullable<string>; wooLongDescription: Nullable<string>; wooSlug: Nullable<string>;
  wooSeoTitle: Nullable<string>; wooMetaDescription: Nullable<string>; wooFocusKeyword: Nullable<string>; wooListingPriceEur: Nullable<number>;
  wooListingStatus: Nullable<string>; createdAt: string; updatedAt: string;
};
export type ProductListProjection = ProductBaseReadProjection & { primaryImageUrl?: string | null };
export type ProductDetailProjection = ProductBaseReadProjection;
export type ProductPublicProjection = Pick<ProductBaseReadProjection, "id"|"slug"|"title"|"type"|"status"|"description"|"productStory"|"brand"|"model"|"manufacturer"|"countryOfOrigin"|"period"|"materials"|"condition"|"conditionDescription"|"lengthValue"|"widthValue"|"heightValue"|"dimensionUnit"|"weightValue"|"weightUnit"|"priceEur"|"priceUsd"|"videoUrl"|"shippingNote"|"customsWarning"|"isFeatured"|"allowMakeOffer"|"allowCashOnDelivery"|"categoryId"|"collectionId"|"seoTitle"|"metaDescription"|"createdAt"|"updatedAt">;
export type ProductAdminProjection = ProductBaseReadProjection;
export type ProductErpProjection = Pick<ProductBaseReadProjection, "id"|"erpReferenceId"|"sku"|"title"|"status"|"categoryId"|"collectionId"|"brand"|"condition"|"lengthValue"|"widthValue"|"heightValue"|"dimensionUnit"|"weightValue"|"weightUnit"|"purchaseCost"|"priceEur"|"stockQuantity"|"updatedAt">;
export type ProductAvailabilityProjection = { productId: string; physicalStock: number; reservedStock: number; reservedStockSupported: boolean; availableStock: number; availableQuantity: number };
/**
 * Sprint 139: the Pending Publish queue's minimal row contract. Membership authority is Warehouse
 * Stock Acceptance provenance (see listPendingPublish below) - not a persisted status - so this is
 * deliberately its own small projection rather than reusing ProductListProjection, which carries no
 * concept of Stock Acceptance at all. stockAcceptedAt is the authoritative ai_product_intakes.appliedAt
 * value for the intake whose resultProductId resolved to this Product, exactly as approved.
 */
export type ProductPendingPublishProjection = { id: string; title: string; stockAcceptedAt: string };
export type ProductWorkspaceReadProjection = ProductErpProjection;
export type ProductReadProjection = ProductBaseReadProjection;
export type CategoryReadProjection = { id: string; name: string; slug: string; description: Nullable<string>; parentId: Nullable<string>; displayImageUrl: Nullable<string>; seoTitle: Nullable<string>; metaDescription: Nullable<string>; displayOrder: number; isActive: boolean; createdAt: string; updatedAt: string };
export type CollectionReadProjection = { id: string; name: string; slug: string; description: Nullable<string>; coverImageUrl: Nullable<string>; seoTitle: Nullable<string>; metaDescription: Nullable<string>; displayOrder: number; isActive: boolean; createdAt: string; updatedAt: string };
export type ProductPhotoReadProjection = { id: string; productId: string; url: string; thumbnailUrl: string; altText: Nullable<string>; sortOrder: number; isPrimary: boolean; filename: string; mimeType: string; sizeBytes: number; width: number; height: number; processingStatus: string; storageKey: Nullable<string>; thumbnailStorageKey: Nullable<string>; processingErrorCode: Nullable<string>; processingUpdatedAt: Nullable<string>; createdAt: string; updatedAt: string };
export type ProductBreakdownDimension = "category" | "brand" | "condition" | "workflowStatus";
export type ProductBreakdownGroup = { key: string; productCount: number; stockQuantity: number; inventoryValue: number };

export interface ProductReadRepository { getById(id: string): Promise<ProductDetailProjection | undefined>; getBySlug(slug: string): Promise<ProductDetailProjection | undefined>; getBySku(sku: string): Promise<ProductDetailProjection | undefined>; getByErpReference(erpReferenceId: string): Promise<ProductDetailProjection | undefined>; getByNoctellaId(id: string): Promise<ProductDetailProjection | undefined>; list(query?: ProductReadListQuery): Promise<ProductListProjection[]>; listForExport(query?: ProductReadListQuery): Promise<ProductListProjection[]>; breakdownByDimension(dimension: ProductBreakdownDimension): Promise<ProductBreakdownGroup[]>; search(query: string, options?: ProductReadListQuery): Promise<ProductListProjection[]>; count(query?: ProductReadListQuery): Promise<number>; listUpdatedSince(updatedSince: string, options?: ProductReadListQuery): Promise<ProductListProjection[]>; listByCategory(categoryId: string, options?: ProductReadListQuery): Promise<ProductListProjection[]>; listByCollection(collectionId: string, options?: ProductReadListQuery): Promise<ProductListProjection[]>; listByStatus(status: string, options?: ProductReadListQuery): Promise<ProductListProjection[]>; listPublished(options?: ProductReadListQuery): Promise<ProductPublicProjection[]>; getAvailabilityProjection(productId: string): Promise<ProductAvailabilityProjection | undefined>; getWorkspaceReadProjection(productId: string): Promise<ProductWorkspaceReadProjection | undefined>; listPendingPublish(query?: ProductReadListQuery): Promise<ProductPendingPublishProjection[]>; countPendingPublish(query?: ProductReadListQuery): Promise<number>; }
export interface CategoryReadRepository { getById(id:string):Promise<CategoryReadProjection|undefined>; getBySlug(slug:string):Promise<CategoryReadProjection|undefined>; list(q?:any):Promise<CategoryReadProjection[]>; count(q?:any):Promise<number>; listWithProductCounts(q?:any):Promise<Array<{ category: CategoryReadProjection; productCount: number }>>; listPublic():Promise<CategoryReadProjection[]>; }
export interface CollectionReadRepository { getById(id:string):Promise<CollectionReadProjection|undefined>; getBySlug(slug:string):Promise<CollectionReadProjection|undefined>; list(q?:any):Promise<CollectionReadProjection[]>; count(q?:any):Promise<number>; listWithProductCounts(q?:any):Promise<Array<{ collection: CollectionReadProjection; productCount: number }>>; listPublic():Promise<CollectionReadProjection[]>; }
export interface ProductPhotoReadRepository { getById(id:string):Promise<ProductPhotoReadProjection|undefined>; listByProduct(productId:string):Promise<ProductPhotoReadProjection[]>; getPrimaryByProduct(productId:string):Promise<ProductPhotoReadProjection|undefined>; countByProduct(productId:string):Promise<number>; listReadyByProduct(productId:string):Promise<ProductPhotoReadProjection[]>; listPubliclyVisibleByProduct(productId:string):Promise<ProductPhotoReadProjection[]>; listAdminByProduct(productId:string):Promise<ProductPhotoReadProjection[]>; listLegacyCompatibleByProduct(productId:string):Promise<ProductPhotoReadProjection[]>; }
export type ProductReadRepositoryBundle = { products: ProductReadRepository; categories: CategoryReadRepository; collections: CollectionReadRepository; photos: ProductPhotoReadRepository; shutdown?: () => Promise<void> };
export type ProductReadServiceContext = { repositories: ProductReadRepositoryBundle };
