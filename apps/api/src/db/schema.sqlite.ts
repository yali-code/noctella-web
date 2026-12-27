import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Sprint 2 persistence: SQLite via Drizzle ORM. Schema mirrors the shapes in
 * @noctella/shared (Product, ProductImage, Category, Collection). Enum-like
 * fields are stored as text and validated at the application layer (zod)
 * against the shared enum values, since SQLite has no native enum type.
 *
 * Chosen to keep a straightforward future migration path to PostgreSQL:
 * column names/types map directly, and swapping the driver only requires
 * changing db/client.ts plus the drizzle-kit dialect.
 */

export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  parentId: text("parent_id"),
  displayImageUrl: text("display_image_url"),
  seoTitle: text("seo_title"),
  metaDescription: text("meta_description"),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

// Explicit codes survive renames and deletion; allocation validates live identity/ancestry.
export const categorySkuCodes = sqliteTable("category_sku_codes", {
  categoryId: text("category_id").primaryKey(),
  parentCategoryId: text("parent_category_id"),
  code: text("code").notNull(),
});

export const collections = sqliteTable("collections", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  coverImageUrl: text("cover_image_url"),
  seoTitle: text("seo_title"),
  metaDescription: text("meta_description"),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const products = sqliteTable("products", {
  id: text("id").primaryKey(),
  erpReferenceId: text("erp_reference_id"),

  // Core
  sku: text("sku").notNull().unique(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  type: text("type").notNull(),
  status: text("status").notNull(),
  salePausedAt: text("sale_paused_at"),
  categoryId: text("category_id"),
  collectionId: text("collection_id"),

  // Product details
  brand: text("brand"),
  model: text("model"),
  manufacturer: text("manufacturer"),
  countryOfOrigin: text("country_of_origin"),
  period: text("period"),
  materials: text("materials"),
  description: text("description"),
  productStory: text("product_story"),
  condition: text("condition"),
  conditionDescription: text("condition_description"),

  // Physical information
  lengthValue: real("length_value"),
  widthValue: real("width_value"),
  heightValue: real("height_value"),
  dimensionUnit: text("dimension_unit"),
  weightValue: real("weight_value"),
  weightUnit: text("weight_unit"),

  // Inventory
  stockQuantity: integer("stock_quantity").notNull().default(1),
  lotItemCount: integer("lot_item_count"),
  purchaseCost: real("purchase_cost"),
  purchaseCurrency: text("purchase_currency"),
  internalNotes: text("internal_notes"),

  // Pricing
  // Sprint 137: nullable - a Draft/Approved Product may not yet have a sale price (warehouse
  // Stock Acceptance never enters one). See db/migrate.ts's ensureProductPriceEurNullable for the
  // existing-database reconciliation (SQLite cannot ALTER COLUMN to drop NOT NULL directly).
  priceEur: real("price_eur"),
  priceUsd: real("price_usd"),
  minOfferPrice: real("min_offer_price"),

  // Media
  videoUrl: text("video_url"),

  // Shipping
  shippingProfile: text("shipping_profile"),
  shippingNote: text("shipping_note"),
  customsWarning: integer("customs_warning", { mode: "boolean" }).notNull().default(false),

  // SEO
  seoTitle: text("seo_title"),
  metaDescription: text("meta_description"),
  keywords: text("keywords"), // JSON-encoded string[]

  // Website options
  isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
  allowMakeOffer: integer("allow_make_offer", { mode: "boolean" }).notNull().default(false),
  allowCashOnDelivery: integer("allow_cash_on_delivery", { mode: "boolean" })
    .notNull()
    .default(false),
  showInArchiveAfterSale: integer("show_in_archive_after_sale", { mode: "boolean" })
    .notNull()
    .default(false),

  // eBay marketplace data (Sprint 3 foundation — all optional)
  ebayTitle: text("ebay_title"),
  ebaySubtitle: text("ebay_subtitle"),
  ebayDescription: text("ebay_description"),
  ebayConditionDescription: text("ebay_condition_description"),
  ebayCategory: text("ebay_category"),
  ebayItemSpecifics: text("ebay_item_specifics"),
  ebayListingPriceEur: real("ebay_listing_price_eur"),
  ebayListingStatus: text("ebay_listing_status"),

  // Etsy marketplace data (Sprint 3 foundation — all optional)
  etsyTitle: text("etsy_title"),
  etsyDescription: text("etsy_description"),
  etsyTags: text("etsy_tags"), // JSON-encoded string[]
  etsyMaterials: text("etsy_materials"),
  etsyStyle: text("etsy_style"),
  etsyOccasion: text("etsy_occasion"),
  etsyListingPriceEur: real("etsy_listing_price_eur"),
  etsyListingStatus: text("etsy_listing_status"),
  // Etsy listing form parity (Phase 1) - all nullable; see packages/shared/src/enums/etsyListing.ts
  etsyTaxonomyId: text("etsy_taxonomy_id"),
  etsyShopSectionId: text("etsy_shop_section_id"),
  etsyQuantity: integer("etsy_quantity"),
  etsySku: text("etsy_sku"),
  etsyWhoMade: text("etsy_who_made"),
  etsyIsSupply: integer("etsy_is_supply", { mode: "boolean" }),
  etsyWhenMade: text("etsy_when_made"),
  etsyVintageYear: integer("etsy_vintage_year"),
  etsyShippingProfileId: text("etsy_shipping_profile_id"),
  etsyProcessingProfileId: text("etsy_processing_profile_id"),
  etsyReturnPolicyId: text("etsy_return_policy_id"),
  etsyRenewalOption: text("etsy_renewal_option"),
  etsyFeatured: integer("etsy_featured", { mode: "boolean" }),
  etsyAdsOptIn: integer("etsy_ads_opt_in", { mode: "boolean" }),
  etsyRestockRequests: integer("etsy_restock_requests", { mode: "boolean" }),
  etsyGpsrManufacturerName: text("etsy_gpsr_manufacturer_name"),
  etsyGpsrManufacturerAddress: text("etsy_gpsr_manufacturer_address"),
  etsyGpsrManufacturerContact: text("etsy_gpsr_manufacturer_contact"),
  etsyGpsrResponsiblePersonName: text("etsy_gpsr_responsible_person_name"),
  etsyGpsrResponsiblePersonAddress: text("etsy_gpsr_responsible_person_address"),
  etsyGpsrResponsiblePersonContact: text("etsy_gpsr_responsible_person_contact"),
  etsyGpsrSafetyInformation: text("etsy_gpsr_safety_information"),
  etsyConsumerGuaranteeInfo: text("etsy_consumer_guarantee_info"),

  // WooCommerce marketplace data (Sprint 3 foundation — all optional)
  wooProductName: text("woo_product_name"),
  wooShortDescription: text("woo_short_description"),
  wooLongDescription: text("woo_long_description"),
  wooSlug: text("woo_slug"),
  wooSeoTitle: text("woo_seo_title"),
  wooMetaDescription: text("woo_meta_description"),
  wooFocusKeyword: text("woo_focus_keyword"),
  wooListingPriceEur: real("woo_listing_price_eur"),
  wooListingStatus: text("woo_listing_status"),

  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});


export const productErpMetadata = sqliteTable("product_erp_metadata", {
  productId: text("product_id").primaryKey(),
  noctellaId: text("noctella_id"),
  barcodeValue: text("barcode_value"),
  purchaseSource: text("purchase_source"),
  provenance: text("provenance"),
  previousOwner: text("previous_owner"),
  auctionHouse: text("auction_house"),
  invoiceReferenceNumber: text("invoice_reference_number"),
  storageLocationReference: text("storage_location_reference"),
  shippingCostEur: real("shipping_cost_eur"),
  packagingCostEur: real("packaging_cost_eur"),
  miscCostsEur: real("misc_costs_eur"),
  actualSalePriceEur: real("actual_sale_price_eur"),
  productWorkflowStatus: text("product_workflow_status"),
  photoStatus: text("photo_status"),
  authenticationStatus: text("authentication_status"),
  marketplacePreparationStatus: text("marketplace_preparation_status"),
  internalPriority: text("internal_priority"),
  operationalNotes: text("operational_notes"),
  depthValue: real("depth_value"),
  depthUnit: text("depth_unit"),
  diameterValue: real("diameter_value"),
  diameterUnit: text("diameter_unit"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  index("idx_product_erp_metadata_noctella").on(table.noctellaId),
  index("idx_product_erp_metadata_barcode").on(table.barcodeValue),
  index("idx_product_erp_metadata_location").on(table.storageLocationReference),
]);

export const erpCommandExecutions = sqliteTable("erp_command_executions", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull(),
  commandId: text("command_id").notNull(),
  requestId: text("request_id"),
  idempotencyKey: text("idempotency_key").notNull(),
  commandType: text("command_type").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  status: text("status").notNull(),
  resultReference: text("result_reference"),
  requestChecksum: text("request_checksum").notNull(),
  safeResultMetadata: text("safe_result_metadata"),
  safeErrorCode: text("safe_error_code"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  completedAt: text("completed_at"),
}, (table) => [
  index("idx_erp_command_executions_client_key").on(table.clientId, table.idempotencyKey),
  index("idx_erp_command_executions_entity").on(table.entityType, table.entityId),
  index("idx_erp_command_executions_status").on(table.status, table.createdAt),
]);

export const productPhotos = sqliteTable("product_photos", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  url: text("url").notNull(),
  thumbnailUrl: text("thumbnail_url").notNull(),
  altText: text("alt_text"),
  sortOrder: integer("sort_order").notNull().default(0),
  isPrimary: integer("is_primary", { mode: "boolean" }).notNull().default(false),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  processingStatus: text("processing_status").notNull().default("Ready"),
  storageKey: text("storage_key"),
  thumbnailStorageKey: text("thumbnail_storage_key"),
  processingErrorCode: text("processing_error_code"),
  processingUpdatedAt: text("processing_updated_at"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  index("idx_product_photos_product").on(table.productId),
  index("idx_product_photos_product_sort").on(table.productId, table.sortOrder),
]);


export const outboxEvents = sqliteTable("outbox_events", {
  id: text("id").primaryKey(),
  eventType: text("event_type").notNull(),
  aggregateType: text("aggregate_type").notNull(),
  aggregateId: text("aggregate_id"),
  idempotencyKey: text("idempotency_key").notNull(),
  payload: text("payload").notNull(),
  status: text("status").notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  availableAt: text("available_at").notNull(),
  lockedAt: text("locked_at"),
  lockedBy: text("locked_by"),
  lastErrorCode: text("last_error_code"),
  lastErrorMessage: text("last_error_message"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  completedAt: text("completed_at"),
  deadLetteredAt: text("dead_lettered_at"),
}, (table) => [
  uniqueIndex("idx_outbox_events_idempotency").on(table.idempotencyKey),
  index("idx_outbox_events_due").on(table.status, table.availableAt),
  index("idx_outbox_events_type").on(table.eventType),
  index("idx_outbox_events_aggregate").on(table.aggregateType, table.aggregateId),
  index("idx_outbox_events_locked").on(table.lockedAt),
]);

export const outboxAttempts = sqliteTable("outbox_attempts", {
  id: text("id").primaryKey(),
  outboxEventId: text("outbox_event_id").notNull(),
  attemptNumber: integer("attempt_number").notNull(),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
  result: text("result").notNull(),
  safeErrorCode: text("safe_error_code"),
  safeErrorMessage: text("safe_error_message"),
}, (table) => [index("idx_outbox_attempts_event").on(table.outboxEventId)]);

export const productImages = sqliteTable("product_images", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  url: text("url").notNull(),
  altText: text("alt_text"),
  sortOrder: integer("sort_order").notNull().default(0),
  isPrimary: integer("is_primary", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

/**
 * Sprint 3: AI listing drafts. Uses its own status column (ai_draft_status
 * values) — intentionally not ProductStatus, per Sprint 3 rules.
 */
export const aiListingDrafts = sqliteTable("ai_listing_drafts", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  status: text("status").notNull(),

  generatedTitle: text("generated_title"),
  generatedDescription: text("generated_description"),
  generatedStory: text("generated_story"),
  generatedConditionDescription: text("generated_condition_description"),

  suggestedCategoryId: text("suggested_category_id"),
  suggestedCollectionId: text("suggested_collection_id"),
  suggestedEurPrice: real("suggested_eur_price"),
  suggestedUsdPrice: real("suggested_usd_price"),
  suggestedMinimumOfferPrice: real("suggested_minimum_offer_price"),

  seoTitle: text("seo_title"),
  metaDescription: text("meta_description"),
  keywords: text("keywords"), // JSON-encoded string[]

  shippingNote: text("shipping_note"),
  customsWarning: integer("customs_warning", { mode: "boolean" }),

  aiConfidenceScore: real("ai_confidence_score"),
  aiModel: text("ai_model"),
  generationPromptVersion: text("generation_prompt_version"),

  // Sprint 89: durable Product.updatedAt captured at generation time - see
  // ensureAiListingDraftColumns in db/migrate.ts for the additive migration.
  // Null for legacy rows; never backfilled.
  baseProductUpdatedAt: text("base_product_updated_at"),

  rejectionReason: text("rejection_reason"),
  reviewedByAdminUserId: text("reviewed_by_admin_user_id"),
  reviewedAt: text("reviewed_at"),

  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

/**
 * Sprint 90: AI Product Intake foundation - a separate aggregate from
 * ai_listing_drafts above (no dependency, no shared table). resultProductId
 * is always null in Sprint 90; reserved for a future Sprint 94 apply
 * transaction, deliberately no foreign-key constraint per approved
 * architecture.
 */
export const aiProductIntakes = sqliteTable(
  "ai_product_intakes",
  {
    id: text("id").primaryKey(),
    status: text("status").notNull().default("open"),
    createdByAdminUserId: text("created_by_admin_user_id").notNull(),
    resultProductId: text("result_product_id").unique(),
    cancelledAt: text("cancelled_at"),
    cancelledByAdminUserId: text("cancelled_by_admin_user_id"),
    cancellationReason: text("cancellation_reason"),
    appliedAt: text("applied_at"),
    appliedByAdminUserId: text("applied_by_admin_user_id"),
    finalizedAt: text("finalized_at"),
    finalizedByAdminUserId: text("finalized_by_admin_user_id"),
    declaredCondition: text("declared_condition"),
    testNote: text("test_note"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [index("idx_ai_product_intakes_status").on(table.status)],
);

/**
 * Sprint 91: AI Intake Photo foundation - a separate, minimal, private
 * staged-photo concept for AiProductIntake. Fully independent of
 * productPhotos (no shared table, storage lifecycle, or promotion logic).
 * No foreign-key constraint, matching the no-FK convention above.
 */
export const aiIntakePhotos = sqliteTable(
  "ai_intake_photos",
  {
    id: text("id").primaryKey(),
    intakeId: text("intake_id").notNull(),
    storageKey: text("storage_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    createdByAdminUserId: text("created_by_admin_user_id").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [index("idx_ai_intake_photos_intake").on(table.intakeId)],
);

/**
 * Sprint 93: AI Intake Field Review foundation - one durable current
 * proposal per intake (unique intakeId). No foreign key, matching the
 * no-FK convention above.
 */
export const aiIntakeProposals = sqliteTable("ai_intake_proposals", {
  id: text("id").primaryKey(),
  intakeId: text("intake_id").notNull().unique(),
  suggestedTitle: text("suggested_title"),
  suggestedDescription: text("suggested_description"),
  suggestedKeywords: text("suggested_keywords"),
  confidenceScore: real("confidence_score"),
  // Sprint 106: expanded AI Full Product Analysis suggestion fields - direct,
  // single-value suggestions (not tracked with the per-field Accept/Edit/
  // Reject/Pending decision columns title/description/keywords use below,
  // since these are discrete values reviewed/edited as a whole at Stock
  // Acceptance time, not long-form text needing word-level review).
  suggestedCategoryId: text("suggested_category_id"),
  suggestedBrand: text("suggested_brand"),
  suggestedModel: text("suggested_model"),
  suggestedManufacturer: text("suggested_manufacturer"),
  suggestedCountryOfOrigin: text("suggested_country_of_origin"),
  suggestedPeriod: text("suggested_period"),
  suggestedMaterials: text("suggested_materials"),
  suggestedCondition: text("suggested_condition"),
  suggestedConditionDescription: text("suggested_condition_description"),
  suggestedSeoTitle: text("suggested_seo_title"),
  suggestedMetaDescription: text("suggested_meta_description"),
  suggestedPriceEur: real("suggested_price_eur"),
  titleDecision: text("title_decision").notNull().default("pending"),
  titleValue: text("title_value"),
  titleReviewedByAdminUserId: text("title_reviewed_by_admin_user_id"),
  titleReviewedAt: text("title_reviewed_at"),
  descriptionDecision: text("description_decision").notNull().default("pending"),
  descriptionValue: text("description_value"),
  descriptionReviewedByAdminUserId: text("description_reviewed_by_admin_user_id"),
  descriptionReviewedAt: text("description_reviewed_at"),
  keywordsDecision: text("keywords_decision").notNull().default("pending"),
  keywordsValue: text("keywords_value"),
  keywordsReviewedByAdminUserId: text("keywords_reviewed_by_admin_user_id"),
  keywordsReviewedAt: text("keywords_reviewed_at"),
  photoSetFingerprint: text("photo_set_fingerprint").notNull(),
  generatedAt: text("generated_at").notNull(),
  providerName: text("provider_name").notNull(),
  promptVersion: text("prompt_version").notNull(),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

/**
 * Sprint 106: a single persisted counter row (id="product_sku") that is the
 * sole source of truth for the next system-generated Product SKU
 * (NOC-000001, NOC-000002, ...) - see
 * repositories/product-write/drizzle.ts's allocateNextProductSkuInTransaction.
 * Narrowly scoped to this one purpose, not a generic sequence facility.
 */
export const productSkuSequence = sqliteTable("product_sku_sequence", {
  id: text("id").primaryKey(),
  nextValue: integer("next_value").notNull(),
});

/** Sprint 4: minimal "Make an Offer" persistence. Never auto-accepted. */
export const offers = sqliteTable("offers", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  offeredAmount: real("offered_amount").notNull(),
  currency: text("currency").notNull(),
  message: text("message"),
  status: text("status").notNull(),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});


/** Sprint 7A: order persistence foundation. No checkout creation, stock reservation, ERP, or invoices. */
export const orders = sqliteTable("orders", {
  id: text("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  orderDraftId: text("order_draft_id"),
  offerId: text("offer_id").unique(),
  customerId: text("customer_id"),
  guestEmail: text("guest_email").notNull(),
  status: text("status").notNull(),
  paymentStatus: text("payment_status").notNull(),
  paymentProvider: text("payment_provider"),
  paymentReference: text("payment_reference"),
  subtotalAmount: real("subtotal_amount").notNull(),
  shippingAmount: real("shipping_amount").notNull().default(0),
  taxAmount: real("tax_amount").notNull().default(0),
  totalAmount: real("total_amount").notNull(),
  currency: text("currency").notNull(),
  billingAddress: text("billing_address").notNull(),
  shippingAddress: text("shipping_address").notNull(),
  notes: text("notes"),
  // Sprint 134: immutable checkout-time shipping-method snapshot - never a foreign key (mirrors
  // paymentReference's existing loose-reference convention), so disabling/editing/renaming a
  // shipping_methods row after the fact never rewrites historical Orders. shippingMethodId is null
  // whenever shippingAmount was resolved without a configured shipping method (legacy/bootstrap
  // state - see use-cases/order/shipping.ts).
  shippingMethodId: text("shipping_method_id"),
  shippingMethodLabel: text("shipping_method_label"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const orderItems = sqliteTable("order_items", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull(),
  productId: text("product_id").notNull(),
  productSku: text("product_sku").notNull(),
  productTitle: text("product_title").notNull(),
  productSlug: text("product_slug").notNull(),
  productType: text("product_type").notNull(),
  productImageUrl: text("product_image_url"),
  quantity: integer("quantity").notNull().default(1),
  unitPrice: real("unit_price").notNull(),
  totalPrice: real("total_price").notNull(),
  currency: text("currency").notNull(),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

/** Sprint 8: immutable stock movement ledger for manual adjustments and order sales. */
export const stockMovements = sqliteTable("stock_movements", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  type: text("type").notNull(),
  quantityDelta: integer("quantity_delta").notNull(),
  stockBefore: integer("stock_before").notNull(),
  stockAfter: integer("stock_after").notNull(),
  orderId: text("order_id"),
  orderItemId: text("order_item_id"),
  note: text("note"),
  createdByAdminUserId: text("created_by_admin_user_id"),
  idempotencyKey: text("idempotency_key").unique(),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const marketplaceConnections = sqliteTable("marketplace_connections", {
  id: text("id").primaryKey(), channel: text("channel").notNull(), accountLabel: text("account_label").notNull(), externalAccountId: text("external_account_id"), encryptedAccessToken: text("encrypted_access_token"), encryptedRefreshToken: text("encrypted_refresh_token"), tokenExpiresAt: text("token_expires_at"), scopes: text("scopes"), status: text("status").notNull(), lastError: text("last_error"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [uniqueIndex("idx_marketplace_connections_channel_account").on(table.channel, table.accountLabel), index("idx_marketplace_connections_channel").on(table.channel)]);
export const instagramPublishAttempts = sqliteTable("instagram_publish_attempts", {
  id: text("id").primaryKey(),
  connectionId: text("connection_id").notNull().references(() => marketplaceConnections.id),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  approvalId: text("approval_id").references(() => socialContentApprovals.id, { onDelete: "restrict" }),
  providerEntryState: text("provider_entry_state"),
  caption: text("caption").notNull(),
  mediaUrl: text("media_url").notNull(),
  containerId: text("container_id"),
  publishedMediaId: text("published_media_id"),
  status: text("status").notNull(),
  lastError: text("last_error"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  publishedAt: text("published_at"),
}, (table) => [
  index("idx_instagram_attempts_connection").on(table.connectionId, table.createdAt),
  uniqueIndex("idx_instagram_attempts_approval_unique").on(table.approvalId),
]);
export const publishJobs = sqliteTable("publish_jobs", {
  id: text("id").primaryKey(), productId: text("product_id").notNull(), channel: text("channel").notNull(), status: text("status").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(), payloadSnapshot: text("payload_snapshot").notNull(), externalListingId: text("external_listing_id"), externalListingUrl: text("external_listing_url"), attemptCount: integer("attempt_count").notNull().default(0), lastError: text("last_error"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), completedAt: text("completed_at"),
}, (table) => [index("idx_publish_jobs_product").on(table.productId), index("idx_publish_jobs_channel").on(table.channel), index("idx_publish_jobs_status").on(table.status)]);
export const publishAttempts = sqliteTable("publish_attempts", {
  id: text("id").primaryKey(), publishJobId: text("publish_job_id").notNull(), attemptNumber: integer("attempt_number").notNull(), requestSnapshot: text("request_snapshot").notNull(), responseSnapshot: text("response_snapshot"), errorCode: text("error_code"), errorMessage: text("error_message"), orderId: text("order_id"), idempotencyKey: text("idempotency_key"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_publish_attempts_job").on(table.publishJobId)]);
export const externalListings = sqliteTable("external_listings", {
  id: text("id").primaryKey(), productId: text("product_id").notNull(), channel: text("channel").notNull(), connectionId: text("connection_id").notNull(), externalListingId: text("external_listing_id").notNull(), externalListingUrl: text("external_listing_url"), externalStatus: text("external_status").notNull(), payloadSnapshot: text("payload_snapshot").notNull(), publishedAt: text("published_at").notNull(), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_external_listings_product").on(table.productId), index("idx_external_listings_channel").on(table.channel), index("idx_external_listings_connection").on(table.connectionId)]);
export const productLifecycleOperations = sqliteTable("product_lifecycle_operations", {
  id: text("id").primaryKey(), productId: text("product_id").notNull(), action: text("action").notNull(), status: text("status").notNull(), reason: text("reason"), previousProductStatus: text("previous_product_status").notNull(), targetSnapshot: text("target_snapshot").notNull(), targetResults: text("target_results").notNull(), actorAdminUserId: text("actor_admin_user_id").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(), completedAt: text("completed_at"),
}, (table) => [index("idx_product_lifecycle_product").on(table.productId), uniqueIndex("idx_product_lifecycle_one_processing").on(table.productId).where(sql`status = 'processing'`)]);


export const marketplaceWebhookEvents = sqliteTable("marketplace_webhook_events", {
  id: text("id").primaryKey(), channel: text("channel").notNull(), externalEventId: text("external_event_id").notNull(), eventType: text("event_type").notNull(), status: text("status").notNull(), signatureValid: integer("signature_valid", { mode: "boolean" }).notNull().default(false), payloadSnapshot: text("payload_snapshot").notNull(), attemptCount: integer("attempt_count").notNull().default(0), lastError: text("last_error"), receivedAt: text("received_at").notNull(), processedAt: text("processed_at"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_webhook_channel_status").on(table.channel, table.status), index("idx_webhook_received").on(table.receivedAt)]);
export const marketplaceOrders = sqliteTable("marketplace_orders", {
  id: text("id").primaryKey(), channel: text("channel").notNull(), externalOrderId: text("external_order_id").notNull(), externalOrderNumber: text("external_order_number"), marketplaceConnectionId: text("marketplace_connection_id").notNull(), internalOrderId: text("internal_order_id"), status: text("status").notNull(), importStatus: text("import_status").notNull().default("pending"), attemptCount: integer("attempt_count").notNull().default(0), lastError: text("last_error"), lastErrorType: text("last_error_type"), retryable: integer("retryable", { mode: "boolean" }).notNull().default(true), currency: text("currency").notNull(), subtotal: real("subtotal").notNull(), shipping: real("shipping").notNull().default(0), tax: real("tax").notNull().default(0), total: real("total").notNull(), buyerEmail: text("buyer_email"), buyerName: text("buyer_name"), shippingAddressSnapshot: text("shipping_address_snapshot"), billingAddressSnapshot: text("billing_address_snapshot"), rawPayloadSnapshot: text("raw_payload_snapshot").notNull(), orderedAt: text("ordered_at").notNull(), importedAt: text("imported_at").notNull(), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_marketplace_orders_channel_status").on(table.channel, table.status), index("idx_marketplace_orders_connection").on(table.marketplaceConnectionId), index("idx_marketplace_orders_ordered").on(table.orderedAt)]);
export const marketplaceOrderItems = sqliteTable("marketplace_order_items", {
  id: text("id").primaryKey(), marketplaceOrderId: text("marketplace_order_id").notNull(), externalOrderItemId: text("external_order_item_id"), externalListingId: text("external_listing_id"), productId: text("product_id"), sku: text("sku"), titleSnapshot: text("title_snapshot").notNull(), quantity: integer("quantity").notNull(), unitPrice: real("unit_price").notNull(), lineTotal: real("line_total").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_marketplace_items_order").on(table.marketplaceOrderId), index("idx_marketplace_items_product").on(table.productId)]);
export const marketplaceSyncRuns = sqliteTable("marketplace_sync_runs", {
  id: text("id").primaryKey(), channel: text("channel").notNull(), syncType: text("sync_type").notNull(), status: text("status").notNull(), startedAt: text("started_at").notNull(), completedAt: text("completed_at"), processedCount: integer("processed_count").notNull().default(0), successCount: integer("success_count").notNull().default(0), failureCount: integer("failure_count").notNull().default(0), lastError: text("last_error"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_sync_runs_channel_status").on(table.channel, table.status), index("idx_sync_runs_started").on(table.startedAt)]);

export const marketplaceImportAttempts = sqliteTable("marketplace_import_attempts", {
  id: text("id").primaryKey(), marketplaceOrderId: text("marketplace_order_id").notNull(), attemptNumber: integer("attempt_number").notNull(), status: text("status").notNull(), errorType: text("error_type"), errorMessage: text("error_message"), retryable: integer("retryable", { mode: "boolean" }).notNull().default(false), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_marketplace_import_attempts_order").on(table.marketplaceOrderId)]);

export const backgroundJobs = sqliteTable("background_jobs", {
  id: text("id").primaryKey(), type: text("type").notNull(), status: text("status").notNull(), channel: text("channel"), productId: text("product_id"), externalListingId: text("external_listing_id"), payloadSnapshot: text("payload_snapshot").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(), priority: integer("priority").notNull().default(0), attemptCount: integer("attempt_count").notNull().default(0), maxAttempts: integer("max_attempts").notNull().default(5), runAfter: text("run_after").notNull(), lockedAt: text("locked_at"), lockedBy: text("locked_by"), claimToken: text("claim_token"), lastError: text("last_error"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), completedAt: text("completed_at"),
}, (table) => [index("idx_background_jobs_status_run").on(table.status, table.runAfter, table.priority), index("idx_background_jobs_type").on(table.type), index("idx_background_jobs_channel").on(table.channel), index("idx_background_jobs_product").on(table.productId), index("idx_background_jobs_external_listing").on(table.externalListingId)]);
export const marketplaceInventorySnapshots = sqliteTable("marketplace_inventory_snapshots", {
  id: text("id").primaryKey(), channel: text("channel").notNull(), productId: text("product_id").notNull(), externalListingId: text("external_listing_id").notNull(), localStock: integer("local_stock").notNull(), marketplaceStock: integer("marketplace_stock").notNull(), capturedAt: text("captured_at").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_inventory_snapshots_listing").on(table.channel, table.externalListingId, table.capturedAt), index("idx_inventory_snapshots_product").on(table.productId, table.capturedAt)]);
export const stockSyncConflicts = sqliteTable("stock_sync_conflicts", {
  id: text("id").primaryKey(), channel: text("channel").notNull(), productId: text("product_id"), externalListingId: text("external_listing_id"), conflictType: text("conflict_type").notNull(), status: text("status").notNull(), localStock: integer("local_stock"), marketplaceStock: integer("marketplace_stock"), detailsSnapshot: text("details_snapshot"), resolution: text("resolution"), detectedAt: text("detected_at").notNull(), resolvedAt: text("resolved_at"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_stock_sync_conflicts_open").on(table.status, table.channel, table.productId), index("idx_stock_sync_conflicts_listing").on(table.externalListingId)]);
export const stockSyncAudit = sqliteTable("stock_sync_audit", {
  id: text("id").primaryKey(), jobId: text("job_id"), channel: text("channel").notNull(), productId: text("product_id").notNull(), externalListingId: text("external_listing_id"), previousMarketplaceStock: integer("previous_marketplace_stock"), requestedMarketplaceStock: integer("requested_marketplace_stock").notNull(), confirmedMarketplaceStock: integer("confirmed_marketplace_stock"), resultStatus: text("result_status").notNull(), errorCode: text("error_code"), errorMessage: text("error_message"), orderId: text("order_id"), idempotencyKey: text("idempotency_key"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_stock_sync_audit_job").on(table.jobId), index("idx_stock_sync_audit_listing").on(table.channel, table.externalListingId, table.createdAt)]);

export const shipments = sqliteTable("shipments", {
  id: text("id").primaryKey(), orderId: text("order_id").notNull(), marketplaceOrderId: text("marketplace_order_id"), channel: text("channel"), carrierCode: text("carrier_code").notNull(), customCarrierName: text("custom_carrier_name"), trackingNumber: text("tracking_number"), trackingUrl: text("tracking_url"), status: text("status").notNull(), shippingCost: real("shipping_cost").notNull().default(0), currency: text("currency").notNull().default("EUR"), shippedAt: text("shipped_at"), deliveredAt: text("delivered_at"), cancelledAt: text("cancelled_at"), returnedAt: text("returned_at"), externalFulfillmentId: text("external_fulfillment_id"), marketplaceFulfillmentStatus: text("marketplace_fulfillment_status"), lastError: text("last_error"), customsSnapshot: text("customs_snapshot"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_shipments_order").on(table.orderId), index("idx_shipments_status").on(table.status), index("idx_shipments_tracking").on(table.trackingNumber), index("idx_shipments_channel").on(table.channel), index("idx_shipments_carrier").on(table.carrierCode)]);
export const shipmentItems = sqliteTable("shipment_items", { id: text("id").primaryKey(), shipmentId: text("shipment_id").notNull(), orderItemId: text("order_item_id").notNull(), quantity: integer("quantity").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_shipment_items_shipment").on(table.shipmentId)]);
export const shipmentEvents = sqliteTable("shipment_events", { id: text("id").primaryKey(), shipmentId: text("shipment_id").notNull(), eventType: text("event_type").notNull(), previousStatus: text("previous_status"), newStatus: text("new_status"), payloadSnapshot: text("payload_snapshot"), errorCode: text("error_code"), errorMessage: text("error_message"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_shipment_events_shipment").on(table.shipmentId, table.createdAt)]);
export const shipmentTrackingUpdates = sqliteTable("shipment_tracking_updates", { id: text("id").primaryKey(), shipmentId: text("shipment_id").notNull(), source: text("source").notNull(), externalStatus: text("external_status"), normalizedStatus: text("normalized_status"), location: text("location"), description: text("description"), occurredAt: text("occurred_at"), payloadSnapshot: text("payload_snapshot"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_tracking_shipment").on(table.shipmentId, table.createdAt)]);
export const saleFinancials = sqliteTable("sale_financials", { id: text("id").primaryKey(), orderId: text("order_id").notNull().unique(), grossRevenue: real("gross_revenue").notNull(), shippingCharged: real("shipping_charged").notNull(), shippingCost: real("shipping_cost").notNull(), marketplaceFee: real("marketplace_fee"), promotedFee: real("promoted_fee"), paymentFee: real("payment_fee"), taxVat: real("tax_vat").notNull().default(0), itemCost: real("item_cost").notNull(), netRevenue: real("net_revenue").notNull(), profit: real("profit").notNull(), currency: text("currency").notNull().default("EUR"), sourceSnapshot: text("source_snapshot").notNull(), completedAt: text("completed_at").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) });
export const saleCompletionExecutions = sqliteTable("sale_completion_executions", { idempotencyKey: text("idempotency_key").primaryKey(), payloadFingerprint: text("payload_fingerprint").notNull(), saleId: text("sale_id").notNull(), resultPayload: text("result_payload").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [uniqueIndex("idx_sale_completion_executions_sale_unique").on(table.saleId)]);

export const returnRequests = sqliteTable("return_requests", { id: text("id").primaryKey(), orderId: text("order_id").notNull(), marketplaceOrderId: text("marketplace_order_id"), shipmentId: text("shipment_id"), channel: text("channel"), externalReturnId: text("external_return_id"), externalReturnNumber: text("external_return_number"), status: text("status").notNull(), reason: text("reason").notNull(), reasonDetails: text("reason_details"), requestedResolution: text("requested_resolution").notNull(), approvedResolution: text("approved_resolution"), buyerMessage: text("buyer_message"), internalNote: text("internal_note"), requestedAt: text("requested_at").notNull(), authorizedAt: text("authorized_at"), receivedAt: text("received_at"), inspectedAt: text("inspected_at"), completedAt: text("completed_at"), cancelledAt: text("cancelled_at"), returnCarrierCode: text("return_carrier_code"), returnTrackingNumber: text("return_tracking_number"), returnTrackingUrl: text("return_tracking_url"), buyerShippedAt: text("buyer_shipped_at"), lastError: text("last_error"), externalReference: text("external_reference"), idempotencyKey: text("idempotency_key"), version: integer("version").notNull().default(0), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_return_requests_order").on(table.orderId), index("idx_return_requests_status").on(table.status), index("idx_return_requests_channel").on(table.channel), index("idx_return_requests_external").on(table.channel, table.externalReturnId), index("idx_return_requests_dates").on(table.requestedAt, table.completedAt)]);
export const returnItems = sqliteTable("return_items", { id: text("id").primaryKey(), returnRequestId: text("return_request_id").notNull(), orderItemId: text("order_item_id").notNull(), productId: text("product_id"), quantityRequested: integer("quantity_requested").notNull(), quantityApproved: integer("quantity_approved"), quantityReceived: integer("quantity_received"), condition: text("condition"), stockDisposition: text("stock_disposition"), inspectionNote: text("inspection_note"), inspectionResult: text("inspection_result"), quantityCompleted: integer("quantity_completed"), completedAt: text("completed_at"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_return_items_request").on(table.returnRequestId), index("idx_return_items_order_item").on(table.orderItemId)]);
export const returnEvents = sqliteTable("return_events", { id: text("id").primaryKey(), returnRequestId: text("return_request_id").notNull(), eventType: text("event_type").notNull(), previousStatus: text("previous_status"), newStatus: text("new_status"), payloadSnapshot: text("payload_snapshot"), errorCode: text("error_code"), errorMessage: text("error_message"), orderId: text("order_id"), idempotencyKey: text("idempotency_key"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_return_events_request").on(table.returnRequestId, table.createdAt)]);
export const refunds = sqliteTable("refunds", { id: text("id").primaryKey(), orderId: text("order_id").notNull(), returnRequestId: text("return_request_id"), channel: text("channel"), externalRefundId: text("external_refund_id"), type: text("type").notNull(), status: text("status").notNull(), currency: text("currency").notNull().default("EUR"), subtotalAmount: real("subtotal_amount").notNull(), shippingAmount: real("shipping_amount").notNull().default(0), taxAmount: real("tax_amount").notNull().default(0), marketplaceFeeAdjustment: real("marketplace_fee_adjustment"), paymentFeeAdjustment: real("payment_fee_adjustment"), totalAmount: real("total_amount").notNull(), reason: text("reason"), idempotencyKey: text("idempotency_key").notNull().unique(), submittedAt: text("submitted_at"), succeededAt: text("succeeded_at"), failedAt: text("failed_at"), lastError: text("last_error"), version: integer("version").notNull().default(0), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_refunds_order").on(table.orderId), index("idx_refunds_return").on(table.returnRequestId), index("idx_refunds_status").on(table.status), index("idx_refunds_channel").on(table.channel), index("idx_refunds_external").on(table.channel, table.externalRefundId), index("idx_refunds_created").on(table.createdAt)]);
export const refundAllocations = sqliteTable("refund_allocations", { id: text("id").primaryKey(), refundId: text("refund_id").notNull(), orderItemId: text("order_item_id"), returnItemId: text("return_item_id"), quantity: integer("quantity"), amount: real("amount").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_refund_allocations_refund").on(table.refundId)]);
export const saleReversals = sqliteTable("sale_reversals", { id: text("id").primaryKey(), orderId: text("order_id").notNull(), returnRequestId: text("return_request_id"), refundId: text("refund_id"), reversalType: text("reversal_type").notNull(), stockReversed: integer("stock_reversed", { mode: "boolean" }).notNull().default(false), financialsReversed: integer("financials_reversed", { mode: "boolean" }).notNull().default(false), originalSaleFinancialId: text("original_sale_financial_id"), sourceSnapshot: text("source_snapshot").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_sale_reversals_order").on(table.orderId), index("idx_sale_reversals_return").on(table.returnRequestId)]);

export const refundEvents = sqliteTable("refund_events", { id: text("id").primaryKey(), refundId: text("refund_id").notNull(), orderId: text("order_id"), eventType: text("event_type").notNull(), previousStatus: text("previous_status"), newStatus: text("new_status"), payloadSnapshot: text("payload_snapshot"), actor: text("actor"), source: text("source"), idempotencyKey: text("idempotency_key"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_refund_events_refund").on(table.refundId, table.createdAt), uniqueIndex("idx_refund_events_idempotency").on(table.idempotencyKey)]);

export const refundAttempts = sqliteTable("refund_attempts", { id: text("id").primaryKey(), refundId: text("refund_id").notNull(), attemptNumber: integer("attempt_number").notNull(), channel: text("channel"), status: text("status").notNull(), externalRefundId: text("external_refund_id"), requestSnapshot: text("request_snapshot").notNull(), responseSnapshot: text("response_snapshot"), errorCode: text("error_code"), errorMessage: text("error_message"), orderId: text("order_id"), idempotencyKey: text("idempotency_key"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_refund_attempts_refund").on(table.refundId), index("idx_refund_attempts_status").on(table.status)]);

export const erpIntegrationClients = sqliteTable("erp_integration_clients", {
  id: text("id").primaryKey(), name: text("name").notNull(), keyHash: text("key_hash").notNull(), keyVersion: text("key_version").notNull(), isActive: integer("is_active", { mode: "boolean" }).notNull().default(true), lastSeenAt: text("last_seen_at"), lastClientVersion: text("last_client_version"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_erp_clients_active").on(table.isActive), index("idx_erp_clients_key_version").on(table.keyVersion)]);
export const erpIntegrationAudit = sqliteTable("erp_integration_audit", {
  id: text("id").primaryKey(), clientId: text("client_id"), requestId: text("request_id"), action: text("action").notNull(), entityType: text("entity_type"), entityId: text("entity_id"), result: text("result").notNull(), safeMetadata: text("safe_metadata"), errorCode: text("error_code"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_erp_audit_client").on(table.clientId), index("idx_erp_audit_request").on(table.requestId), index("idx_erp_audit_created").on(table.createdAt)]);
export const erpSyncCheckpoints = sqliteTable("erp_sync_checkpoints", {
  id: text("id").primaryKey(), clientId: text("client_id").notNull(), requestId: text("request_id"), checkpointToken: text("checkpoint_token").notNull(), acknowledgedAt: text("acknowledged_at").notNull(), safeMetadata: text("safe_metadata"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_erp_checkpoints_client").on(table.clientId), index("idx_erp_checkpoints_token").on(table.checkpointToken), index("idx_erp_checkpoints_request").on(table.requestId)]);

export const suppliers = sqliteTable("suppliers", {
  id: text("id").primaryKey(), erpReferenceId: text("erp_reference_id"), name: text("name").notNull(), normalizedName: text("normalized_name").notNull(), supplierType: text("supplier_type").notNull(), countryCode: text("country_code"), city: text("city"), email: text("email"), phone: text("phone"), website: text("website"), taxNumber: text("tax_number"), notes: text("notes"), status: text("status").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_suppliers_status").on(table.status), index("idx_suppliers_ref").on(table.erpReferenceId), index("idx_suppliers_name_country").on(table.normalizedName, table.countryCode)]);
export const purchases = sqliteTable("purchases", {
  id: text("id").primaryKey(), erpReferenceId: text("erp_reference_id"), supplierId: text("supplier_id"), sourceType: text("source_type").notNull(), externalReference: text("external_reference"), invoiceReferenceNumber: text("invoice_reference_number"), auctionHouse: text("auction_house"), auctionDate: text("auction_date"), currency: text("currency").notNull().default("EUR"), itemSubtotal: real("item_subtotal").notNull(), buyerPremium: real("buyer_premium"), shippingCost: real("shipping_cost"), customsCost: real("customs_cost"), packagingCost: real("packaging_cost"), taxVat: real("tax_vat"), miscellaneousCost: real("miscellaneous_cost"), totalCost: real("total_cost"), status: text("status").notNull(), orderedAt: text("ordered_at"), receivedAt: text("received_at"), notes: text("notes"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_purchases_status").on(table.status), index("idx_purchases_supplier").on(table.supplierId), index("idx_purchases_dates").on(table.orderedAt, table.receivedAt), index("idx_purchases_ref").on(table.erpReferenceId, table.externalReference, table.invoiceReferenceNumber)]);
export const purchaseLines = sqliteTable("purchase_lines", { id: text("id").primaryKey(), purchaseId: text("purchase_id").notNull(), productId: text("product_id"), sourceLineReference: text("source_line_reference"), titleSnapshot: text("title_snapshot").notNull(), quantity: integer("quantity").notNull(), receivedQuantity: integer("received_quantity").notNull().default(0), unitPurchaseCost: real("unit_purchase_cost").notNull(), weight: real("weight"), manualAllocatedCost: real("manual_allocated_cost"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_purchase_lines_purchase").on(table.purchaseId), index("idx_purchase_lines_product").on(table.productId)]);
export const purchaseAllocations = sqliteTable("purchase_allocations", { id: text("id").primaryKey(), purchaseId: text("purchase_id").notNull(), purchaseLineId: text("purchase_line_id").notNull(), productId: text("product_id"), allocationMethod: text("allocation_method").notNull(), allocatedShippingCost: real("allocated_shipping_cost"), allocatedCustomsCost: real("allocated_customs_cost"), allocatedPackagingCost: real("allocated_packaging_cost"), allocatedBuyerPremium: real("allocated_buyer_premium"), allocatedMiscCost: real("allocated_misc_cost"), allocatedTaxVat: real("allocated_tax_vat"), allocatedTotalCost: real("allocated_total_cost").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_purchase_allocations_purchase").on(table.purchaseId), index("idx_purchase_allocations_line").on(table.purchaseLineId)]);
export const purchaseReceipts = sqliteTable("purchase_receipts", { id: text("id").primaryKey(), purchaseId: text("purchase_id").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(), receivedAt: text("received_at").notNull(), note: text("note"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_purchase_receipts_purchase").on(table.purchaseId)]);
export const purchaseReceiptLines = sqliteTable("purchase_receipt_lines", { id: text("id").primaryKey(), receiptId: text("receipt_id").notNull(), purchaseLineId: text("purchase_line_id").notNull(), quantityReceived: integer("quantity_received").notNull(), stockMovementId: text("stock_movement_id"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_purchase_receipt_lines_receipt").on(table.receiptId)]);
export const purchaseEvents = sqliteTable("purchase_events", { id: text("id").primaryKey(), purchaseId: text("purchase_id").notNull(), eventType: text("event_type").notNull(), safeMetadata: text("safe_metadata"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_purchase_events_purchase").on(table.purchaseId, table.createdAt)]);


export const invoices = sqliteTable("invoices", { id: text("id").primaryKey(), erpReferenceId: text("erp_reference_id"), orderId: text("order_id").notNull(), customerId: text("customer_id"), invoiceNumber: text("invoice_number"), invoiceType: text("invoice_type").notNull(), status: text("status").notNull(), currency: text("currency").notNull().default("EUR"), calculationMode: text("calculation_mode").notNull().default("Automatic"), taxTreatment: text("tax_treatment").notNull().default("StandardVAT"), pricesIncludeVat: integer("prices_include_vat", { mode: "boolean" }).notNull().default(false), issuedAt: text("issued_at"), dueAt: text("due_at"), paidAt: text("paid_at"), cancelledAt: text("cancelled_at"), sellerSnapshot: text("seller_snapshot").notNull(), customerSnapshot: text("customer_snapshot").notNull(), billingAddressSnapshot: text("billing_address_snapshot"), shippingAddressSnapshot: text("shipping_address_snapshot"), subtotal: real("subtotal").notNull(), shippingAmount: real("shipping_amount").notNull().default(0), shippingVatRate: real("shipping_vat_rate").notNull().default(0), shippingVatAmount: real("shipping_vat_amount").notNull().default(0), discountAmount: real("discount_amount").notNull().default(0), taxVatAmount: real("tax_vat_amount").notNull().default(0), totalAmount: real("total_amount").notNull(), notes: text("notes"), invoiceFooter: text("invoice_footer"), sourceSnapshot: text("source_snapshot").notNull(),
  // Sprint 79 correction: nullable, not order_id itself — see migrate.ts's ensureInvoiceAccountingColumns
  // for why a direct unique index on order_id (filtered to SalesInvoice) is unsafe against
  // historical duplicate SalesInvoice rows that were legal before this sprint. Only ever NULL for
  // a pre-existing ambiguous duplicate group; every new SalesInvoice always sets this to its own order_id.
  salesInvoiceOrderKey: text("sales_invoice_order_key"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [uniqueIndex("idx_invoices_erp_reference_unique").on(table.erpReferenceId), uniqueIndex("idx_invoices_number_unique").on(table.invoiceNumber), index("idx_invoices_order").on(table.orderId), index("idx_invoices_customer").on(table.customerId), index("idx_invoices_status").on(table.status), index("idx_invoices_type").on(table.invoiceType), index("idx_invoices_dates").on(table.issuedAt, table.createdAt)]);
export const invoiceLines = sqliteTable("invoice_lines", { id: text("id").primaryKey(), invoiceId: text("invoice_id").notNull(), orderItemId: text("order_item_id"), productId: text("product_id"), skuSnapshot: text("sku_snapshot"), titleSnapshot: text("title_snapshot").notNull(), quantity: integer("quantity").notNull(), unitPrice: real("unit_price").notNull(), discountAmount: real("discount_amount").notNull().default(0), vatRate: real("vat_rate").notNull().default(0), taxVatAmount: real("tax_vat_amount").notNull().default(0), lineTotal: real("line_total").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_invoice_lines_invoice").on(table.invoiceId), index("idx_invoice_lines_order_item").on(table.orderItemId), index("idx_invoice_lines_product").on(table.productId)]);
export const invoiceEvents = sqliteTable("invoice_events", { id: text("id").primaryKey(), invoiceId: text("invoice_id").notNull(), eventType: text("event_type").notNull(), previousStatus: text("previous_status"), newStatus: text("new_status"), safeMetadata: text("safe_metadata"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_invoice_events_invoice").on(table.invoiceId, table.createdAt)]);
/** Sprint 79: singleton row (id "default") — one active company profile, used as the invoice seller-snapshot source. */
export const companyProfile = sqliteTable("company_profile", { id: text("id").primaryKey(), legalName: text("legal_name").notNull(), tradeName: text("trade_name"), registrationNumber: text("registration_number").notNull(), vatNumber: text("vat_number"), addressLine1: text("address_line1").notNull(), addressLine2: text("address_line2"), city: text("city").notNull(), postalCode: text("postal_code").notNull(), country: text("country").notNull(), email: text("email").notNull(), phone: text("phone").notNull(), website: text("website"), bankName: text("bank_name"), iban: text("iban"), bic: text("bic"), invoiceFooter: text("invoice_footer"), defaultPaymentTermsDays: integer("default_payment_terms_days").notNull().default(14), defaultVatRate: real("default_vat_rate").notNull().default(20), defaultTaxTreatment: text("default_tax_treatment").notNull().default("StandardVAT"), defaultPricesIncludeVat: integer("default_prices_include_vat", { mode: "boolean" }).notNull().default(false), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) });

/**
 * Sprint 134: Admin-configurable checkout-time shipping methods. countryCodes/shippingProfiles
 * are JSON-encoded string[] (null/empty = unrestricted - eligible for every country/profile).
 * flatAmountEurCents/freeThresholdEurCents are deterministic integer EUR cents (never floating
 * decimals), matching the project's canonical monetary-comparison convention. Never hard-deleted -
 * isActive is the only lifecycle control, so historical Order shipping snapshots (orders.shipping_method_id/label)
 * remain meaningful even after a method is retired.
 */
export const shippingMethods = sqliteTable("shipping_methods", { id: text("id").primaryKey(), label: text("label").notNull(), isActive: integer("is_active", { mode: "boolean" }).notNull().default(true), sortOrder: integer("sort_order").notNull().default(0), ruleType: text("rule_type").notNull(), flatAmountEurCents: integer("flat_amount_eur_cents"), freeThresholdEurCents: integer("free_threshold_eur_cents"), countryCodes: text("country_codes"), shippingProfiles: text("shipping_profiles"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_shipping_methods_active_sort").on(table.isActive, table.sortOrder)]);
export const financeEntries = sqliteTable("finance_entries", { id: text("id").primaryKey(), orderId: text("order_id"), invoiceId: text("invoice_id"), refundId: text("refund_id"), saleReversalId: text("sale_reversal_id"), entryType: text("entry_type").notNull(), currency: text("currency").notNull().default("EUR"), amount: real("amount").notNull(), sourceReference: text("source_reference").notNull(), sourceSnapshot: text("source_snapshot").notNull(), idempotencyKey: text("idempotency_key").notNull(), occurredAt: text("occurred_at").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [uniqueIndex("idx_finance_entries_idempotency_unique").on(table.idempotencyKey), index("idx_finance_entries_order").on(table.orderId), index("idx_finance_entries_invoice").on(table.invoiceId), index("idx_finance_entries_refund").on(table.refundId), index("idx_finance_entries_reversal").on(table.saleReversalId), index("idx_finance_entries_type_date").on(table.entryType, table.occurredAt)]);

export const customerProfiles = sqliteTable("customer_profiles", { id: text("id").primaryKey(), erpReferenceId: text("erp_reference_id"), marketplaceBuyerId: text("marketplace_buyer_id"), email: text("email"), phone: text("phone"), vatNumber: text("vat_number"), name: text("name"), status: text("status").notNull().default("Active"), source: text("source").notNull().default("ERP"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_customer_profiles_email").on(table.email), index("idx_customer_profiles_phone").on(table.phone), index("idx_customer_profiles_erp").on(table.erpReferenceId), index("idx_customer_profiles_marketplace").on(table.marketplaceBuyerId), index("idx_customer_profiles_vat").on(table.vatNumber)]);
export const customerAddresses = sqliteTable("customer_addresses", { id: text("id").primaryKey(), customerId: text("customer_id").notNull(), type: text("type").notNull(), name: text("name"), line1: text("line1"), line2: text("line2"), city: text("city"), region: text("region"), postalCode: text("postal_code"), country: text("country"), countryCode: text("country_code"), fingerprint: text("fingerprint"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_customer_addresses_customer").on(table.customerId), index("idx_customer_addresses_fingerprint").on(table.fingerprint)]);
export const customerAccounts = sqliteTable("customer_accounts", { id: text("id").primaryKey(), customerId: text("customer_id").notNull().unique(), normalizedEmail: text("normalized_email").notNull().unique(), passwordHash: text("password_hash"), emailVerifiedAt: text("email_verified_at"), status: text("status").notNull().default("active"), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull() });
export const customerSessions = sqliteTable("customer_sessions", { id: text("id").primaryKey(), accountId: text("account_id").notNull(), tokenHash: text("token_hash").notNull().unique(), expiresAt: text("expires_at").notNull(), revokedAt: text("revoked_at"), createdAt: text("created_at").notNull() }, (table) => [index("idx_customer_sessions_account").on(table.accountId), index("idx_customer_sessions_expiry").on(table.expiresAt)]);
export const customerSecurityTokens = sqliteTable("customer_security_tokens", { id: text("id").primaryKey(), accountId: text("account_id").notNull(), purpose: text("purpose").notNull(), tokenHash: text("token_hash").notNull().unique(), expiresAt: text("expires_at").notNull(), consumedAt: text("consumed_at"), createdAt: text("created_at").notNull() }, (table) => [index("idx_customer_security_tokens_account").on(table.accountId, table.purpose), index("idx_customer_security_tokens_expiry").on(table.expiresAt)]);
export const customerAuthProviders = sqliteTable("customer_auth_providers", { id: text("id").primaryKey(), accountId: text("account_id").notNull(), provider: text("provider").notNull(), subject: text("subject").notNull(), createdAt: text("created_at").notNull() }, (table) => [uniqueIndex("idx_customer_auth_providers_subject").on(table.provider, table.subject), uniqueIndex("idx_customer_auth_providers_account").on(table.accountId, table.provider)]);
export const customerOAuthAttempts = sqliteTable("customer_oauth_attempts", { id: text("id").primaryKey(), stateHash: text("state_hash").notNull().unique(), nonce: text("nonce").notNull(), codeVerifier: text("code_verifier").notNull(), expiresAt: text("expires_at").notNull(), consumedAt: text("consumed_at"), createdAt: text("created_at").notNull() }, (table) => [index("idx_customer_oauth_attempts_expiry").on(table.expiresAt)]);
export const customerNotes = sqliteTable("customer_notes", { id: text("id").primaryKey(), customerId: text("customer_id").notNull(), body: text("body").notNull(), version: integer("version").notNull().default(1), archivedAt: text("archived_at"), safeMetadata: text("safe_metadata"), createdBy: text("created_by"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_customer_notes_customer").on(table.customerId, table.createdAt)]);
export const customerTags = sqliteTable("customer_tags", { id: text("id").primaryKey(), customerId: text("customer_id").notNull(), tag: text("tag").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [uniqueIndex("idx_customer_tags_unique").on(table.customerId, table.tag)]);

/**
 * Sprint 140: the normalized Product Marketing Tag taxonomy - a distinct concept from Product
 * Category, Collections, SEO keywords, and Etsy listing tags (see Sprint 139/140 Discovery).
 * `key` is the canonicalized machine key (see services/marketingTags.ts's canonicalizeMarketingTagKey -
 * deliberately NOT the shared validation/common.ts slugify(), which hyphenates apostrophes rather
 * than stripping them); `label` is the admin-facing friendly text. No FK constraint on
 * product_marketing_tags, matching this schema's established convention (e.g.
 * ai_product_intakes.resultProductId).
 */
export const marketingTags = sqliteTable("marketing_tags", { id: text("id").primaryKey(), key: text("key").notNull(), label: text("label").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [uniqueIndex("idx_marketing_tags_key_unique").on(table.key)]);
export const productMarketingTags = sqliteTable("product_marketing_tags", { id: text("id").primaryKey(), productId: text("product_id").notNull(), marketingTagId: text("marketing_tag_id").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [uniqueIndex("idx_product_marketing_tags_unique").on(table.productId, table.marketingTagId)]);
export const customerWatchlist = sqliteTable("customer_watchlist", { id: text("id").primaryKey(), customerId: text("customer_id").notNull(), reason: text("reason"), severity: text("severity").notNull().default("Info"), active: integer("active", { mode: "boolean" }).notNull().default(true), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_customer_watchlist_customer").on(table.customerId, table.active)]);
export const customerEvents = sqliteTable("customer_events", { id: text("id").primaryKey(), customerId: text("customer_id").notNull(), eventType: text("event_type").notNull(), entityType: text("entity_type"), entityId: text("entity_id"), safeMetadata: text("safe_metadata"), occurredAt: text("occurred_at").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_customer_events_customer").on(table.customerId, table.occurredAt)]);
export const customerStatistics = sqliteTable("customer_statistics", { customerId: text("customer_id").primaryKey(), lifetimeValue: real("lifetime_value"), orderCount: integer("order_count"), averageOrderValue: real("average_order_value"), refundPercent: real("refund_percent"), returnPercent: real("return_percent"), lastPurchaseAt: text("last_purchase_at"), favouriteCategory: text("favourite_category"), favouriteMarketplace: text("favourite_marketplace"), favouriteBrand: text("favourite_brand"), country: text("country"), currency: text("currency"), customerScore: real("customer_score"), daysSinceLastPurchase: integer("days_since_last_purchase"), calculatedAt: text("calculated_at").notNull() });
export const customerPreferences = sqliteTable("customer_preferences", { customerId: text("customer_id").primaryKey(), language: text("language"), currency: text("currency"), preferredMarketplace: text("preferred_marketplace"), safeMetadata: text("safe_metadata"), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) });
export const customerConsents = sqliteTable("customer_consents", { id: text("id").primaryKey(), customerId: text("customer_id").notNull(), consentType: text("consent_type").notNull(), granted: integer("granted", { mode: "boolean" }).notNull(), privacyVersion: text("privacy_version"), requestType: text("request_type"), safeMetadata: text("safe_metadata"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_customer_consents_customer").on(table.customerId, table.createdAt)]);
export const customerMergeHistory = sqliteTable("customer_merge_history", { id: text("id").primaryKey(), sourceCustomerId: text("source_customer_id").notNull(), targetCustomerId: text("target_customer_id").notNull(), idempotencyKey: text("idempotency_key").notNull(), safeMetadata: text("safe_metadata"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [uniqueIndex("idx_customer_merge_history_key").on(table.idempotencyKey)]);
export const customerIdentityLinks = sqliteTable("customer_identity_links", { id: text("id").primaryKey(), customerId: text("customer_id").notNull(), provider: text("provider").notNull(), externalId: text("external_id").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [uniqueIndex("idx_customer_identity_links_unique").on(table.provider, table.externalId), index("idx_customer_identity_links_customer").on(table.customerId)]);

/** Sprint 64B: admin authentication foundation. */
export const adminUsers = sqliteTable("admin_users", { id: text("id").primaryKey(), email: text("email").notNull().unique(), passwordHash: text("password_hash").notNull(), role: text("role").notNull(), status: text("status").notNull().default("active"), sessionVersion: integer("session_version").notNull().default(1), lastLoginAt: text("last_login_at"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) });
export const adminSessions = sqliteTable("admin_sessions", { id: text("id").primaryKey(), tokenHash: text("token_hash").notNull().unique(), adminUserId: text("admin_user_id").notNull(), sessionVersion: integer("session_version").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), lastSeenAt: text("last_seen_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), expiresAt: text("expires_at").notNull() }, (table) => [index("idx_admin_sessions_admin_user").on(table.adminUserId)]);
export const adminAuthEvents = sqliteTable("admin_auth_events", { id: text("id").primaryKey(), adminUserId: text("admin_user_id"), email: text("email").notNull(), eventType: text("event_type").notNull(), ipAddress: text("ip_address"), userAgent: text("user_agent"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table) => [index("idx_admin_auth_events_email_created").on(table.email, table.createdAt), index("idx_admin_auth_events_admin_user").on(table.adminUserId)]);

export const warehouses = sqliteTable("warehouses", { id: text("id").primaryKey(), erpReferenceId: text("erp_reference_id").unique(), name: text("name").notNull(), code: text("code").notNull().unique(), status: text("status").notNull(), countryCode: text("country_code"), city: text("city"), addressSummary: text("address_summary"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) });
export const warehouseLocations = sqliteTable("warehouse_locations", { id: text("id").primaryKey(), warehouseId: text("warehouse_id").notNull(), parentLocationId: text("parent_location_id"), erpReferenceId: text("erp_reference_id").unique(), code: text("code").notNull(), name: text("name").notNull(), locationType: text("location_type").notNull(), status: text("status").notNull(), sortOrder: integer("sort_order").notNull().default(0), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[uniqueIndex("idx_warehouse_locations_warehouse_code_unique").on(table.warehouseId, table.code), index("idx_warehouse_locations_warehouse_status").on(table.warehouseId, table.status)]);
export const productLocationAssignments = sqliteTable("product_location_assignments", { id: text("id").primaryKey(), productId: text("product_id").notNull(), warehouseLocationId: text("warehouse_location_id").notNull(), isPrimary: integer("is_primary", { mode:"boolean" }).notNull().default(false), referenceNote: text("reference_note"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[uniqueIndex("idx_product_location_unique").on(table.productId, table.warehouseLocationId)]);
export const stockReservations = sqliteTable("stock_reservations", { id: text("id").primaryKey(), orderId: text("order_id"), productId: text("product_id").notNull(), reservationReference: text("reservation_reference").notNull(), reason: text("reason").notNull(), quantity: integer("quantity").notNull(), status: text("status").notNull(), expiresAt: text("expires_at"), releasedAt: text("released_at"), consumedAt: text("consumed_at"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[index("idx_stock_reservations_product_status").on(table.productId, table.status, table.expiresAt), index("idx_stock_reservations_order_status").on(table.orderId, table.status)]);
export const pickingTasks = sqliteTable("picking_tasks", { id: text("id").primaryKey(), orderId: text("order_id").notNull(), shipmentId: text("shipment_id"), status: text("status").notNull(), assignedClientId: text("assigned_client_id"), startedAt: text("started_at"), completedAt: text("completed_at"), cancelledAt: text("cancelled_at"), safeNotes: text("safe_notes"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[index("idx_picking_tasks_order_status").on(table.orderId, table.status, table.createdAt)]);
export const pickingTaskLines = sqliteTable("picking_task_lines", { id: text("id").primaryKey(), pickingTaskId: text("picking_task_id").notNull(), productId: text("product_id").notNull(), orderItemId: text("order_item_id"), sourceLocationId: text("source_location_id"), requestedQuantity: integer("requested_quantity").notNull(), pickedQuantity: integer("picked_quantity").notNull().default(0), shortQuantity: integer("short_quantity").notNull().default(0), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[index("idx_picking_task_lines_task").on(table.pickingTaskId)]);
export const packingTasks = sqliteTable("packing_tasks", { id: text("id").primaryKey(), orderId: text("order_id").notNull(), shipmentId: text("shipment_id"), pickingTaskId: text("picking_task_id"), status: text("status").notNull(), packageCount: integer("package_count").notNull().default(1), totalWeight: real("total_weight"), dimensionsSnapshot: text("dimensions_snapshot"), packingMaterialsSnapshot: text("packing_materials_snapshot"), startedAt: text("started_at"), completedAt: text("completed_at"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[index("idx_packing_tasks_order_status").on(table.orderId, table.status, table.createdAt)]);
export const packingTaskLines = sqliteTable("packing_task_lines", { id: text("id").primaryKey(), packingTaskId: text("packing_task_id").notNull(), productId: text("product_id").notNull(), orderItemId: text("order_item_id"), quantity: integer("quantity").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[index("idx_packing_task_lines_task").on(table.packingTaskId)]);
export const warehouseEvents = sqliteTable("warehouse_events", { id: text("id").primaryKey(), warehouseId: text("warehouse_id"), locationId: text("location_id"), productId: text("product_id"), orderId: text("order_id"), shipmentId: text("shipment_id"), reservationId: text("reservation_id"), pickingTaskId: text("picking_task_id"), packingTaskId: text("packing_task_id"), eventType: text("event_type").notNull(), safeMetadata: text("safe_metadata"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[index("idx_warehouse_events_product_time").on(table.productId, table.createdAt), index("idx_warehouse_events_order_time").on(table.orderId, table.createdAt), index("idx_warehouse_events_type_time").on(table.eventType, table.createdAt)]);

export const payments = sqliteTable("payments", { id: text("id").primaryKey(), orderId: text("order_id"), provider: text("provider").notNull(), providerReference: text("provider_reference"), providerTransactionReference: text("provider_transaction_reference"), status: text("status").notNull(), amount: real("amount").notNull(), expectedAmountCents: integer("expected_amount_cents"), currency: text("currency").notNull().default("EUR"), idempotencyKey: text("idempotency_key").notNull().unique(), checkoutSnapshot: text("checkout_snapshot"), safeMetadata: text("safe_metadata"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[index("idx_payments_order").on(table.orderId), uniqueIndex("idx_payments_provider_reference_unique").on(table.provider, table.providerReference).where(sql`provider_reference IS NOT NULL`), uniqueIndex("idx_payments_provider_transaction_unique").on(table.provider, table.providerTransactionReference).where(sql`provider_transaction_reference IS NOT NULL`), uniqueIndex("idx_payments_order_unique").on(table.orderId).where(sql`order_id IS NOT NULL`)]);
export const paymentEvents = sqliteTable("payment_events", { id:text("id").primaryKey(), provider:text("provider").notNull(), providerEventId:text("provider_event_id").notNull(), eventType:text("event_type").notNull(), paymentId:text("payment_id"), status:text("status").notNull(), resultClassification:text("result_classification"), errorCode:text("error_code"), createdAt:text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt:text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[uniqueIndex("idx_payment_events_provider_event_unique").on(table.provider,table.providerEventId),index("idx_payment_events_payment").on(table.paymentId)]);
export const customers = sqliteTable("customers", { id: text("id").primaryKey(), email: text("email"), displayName: text("display_name"), phone: text("phone"), erpReferenceId: text("erp_reference_id").unique(), safeMetadata: text("safe_metadata"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[uniqueIndex("idx_customers_email_unique").on(table.email)]);
export const erpCustomerLinks = sqliteTable("erp_customer_links", { id: text("id").primaryKey(), customerId: text("customer_id").notNull(), erpReferenceId: text("erp_reference_id").notNull().unique(), status: text("status").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`) }, (table)=>[index("idx_erp_customer_links_customer").on(table.customerId)]);

/**
 * Sprint 107: in-flight, unapproved AI marketplace-preparation proposal - one
 * row per (productId, channel), narrowly scoped to the Marketplace
 * Preparation stage between canonical Stock Acceptance and the existing,
 * unchanged publish pipeline (services/publishing.ts/marketplacePublishing.ts).
 * Never the destination of approved content itself - approval copies
 * admin-reviewed values onto the existing Product marketplace-field columns
 * (see use-cases/marketplace-preparation/useCases.ts), exactly mirroring
 * ai_listing_drafts' approve-then-write-to-Product pattern, deliberately not
 * reusing that table (it has no channel dimension and is independently owned
 * - see Sprint 107 Discovery). baseProductUpdatedAt is the AI-Draft-proven
 * staleness baseline (Sprint 89 pattern), compared against Product.updatedAt
 * via the existing updateWithExpectedVersion mechanism at approval time -
 * never a new versioning system.
 */
export const marketplacePreparations = sqliteTable(
  "marketplace_preparations",
  {
    id: text("id").primaryKey(),
    productId: text("product_id").notNull(),
    channel: text("channel").notNull(),
    status: text("status").notNull().default("pending"),
    baseProductUpdatedAt: text("base_product_updated_at").notNull(),
    suggestedTitle: text("suggested_title"),
    suggestedDescription: text("suggested_description"),
    suggestedConditionDescription: text("suggested_condition_description"),
    suggestedItemSpecifics: text("suggested_item_specifics"),
    suggestedTags: text("suggested_tags"), // JSON-encoded string[] (Etsy)
    suggestedMaterials: text("suggested_materials"),
    suggestedStyle: text("suggested_style"),
    suggestedOccasion: text("suggested_occasion"),
    suggestedShortDescription: text("suggested_short_description"),
    suggestedSeoTitle: text("suggested_seo_title"),
    suggestedMetaDescription: text("suggested_meta_description"),
    suggestedFocusKeyword: text("suggested_focus_keyword"),
    providerName: text("provider_name").notNull(),
    promptVersion: text("prompt_version").notNull(),
    generatedAt: text("generated_at").notNull(),
    appliedAt: text("applied_at"),
    appliedByAdminUserId: text("applied_by_admin_user_id"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [uniqueIndex("idx_marketplace_preparations_product_channel").on(table.productId, table.channel)],
);

/**
 * Sprint 148: the isolated, non-channel-scoped canonical Product AI proposal - one row per
 * product_id (never per channel; see Sprint 148 Architecture Review Option B - deliberately NOT
 * marketplace_preparations with a fake channel). Never the destination of approved content
 * itself; Accept copies admin-SELECTED suggested values onto the existing Product columns
 * (brand, model, ..., weightUnit) and additively onto Marketing Tags - never a bulk/blind
 * overwrite. base_product_updated_at is the Product-version staleness baseline (mirrors
 * marketplace_preparations exactly); this row's own updated_at is the proposal-freshness token
 * Accept must be given back. No confidence/evidence/provenance column exists here by design.
 */
export const canonicalProductAiProposals = sqliteTable(
  "canonical_product_ai_proposals",
  {
    id: text("id").primaryKey(),
    productId: text("product_id").notNull(),
    status: text("status").notNull().default("pending"),
    baseProductUpdatedAt: text("base_product_updated_at").notNull(),
    suggestedBrand: text("suggested_brand"),
    suggestedModel: text("suggested_model"),
    suggestedManufacturer: text("suggested_manufacturer"),
    suggestedCountryOfOrigin: text("suggested_country_of_origin"),
    suggestedPeriod: text("suggested_period"),
    suggestedMaterials: text("suggested_materials"),
    suggestedDescription: text("suggested_description"),
    suggestedProductStory: text("suggested_product_story"),
    suggestedCondition: text("suggested_condition"),
    suggestedConditionDescription: text("suggested_condition_description"),
    suggestedLengthValue: real("suggested_length_value"),
    suggestedWidthValue: real("suggested_width_value"),
    suggestedHeightValue: real("suggested_height_value"),
    suggestedDimensionUnit: text("suggested_dimension_unit"),
    suggestedWeightValue: real("suggested_weight_value"),
    suggestedWeightUnit: text("suggested_weight_unit"),
    suggestedMarketingTags: text("suggested_marketing_tags"), // JSON-encoded string[]
    providerName: text("provider_name").notNull(),
    promptVersion: text("prompt_version").notNull(),
    generatedAt: text("generated_at").notNull(),
    appliedAt: text("applied_at"),
    appliedByAdminUserId: text("applied_by_admin_user_id"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [uniqueIndex("idx_canonical_product_ai_proposals_product").on(table.productId)],
);

export const socialContents = sqliteTable("social_contents", {
  id: text("id").primaryKey(),
  platform: text("platform").notNull().default("instagram"),
  accountLabel: text("account_label").notNull().default("vault"),
  contentType: text("content_type").notNull(),
  status: text("status").notNull().default("draft"),
  caption: text("caption").notNull().default(""),
  hashtags: text("hashtags"),
  concept: text("concept"),
  aiProvider: text("ai_provider"),
  aiModel: text("ai_model"),
  aiPromptVersion: text("ai_prompt_version"),
  aiGeneratedAt: text("ai_generated_at"),
  aiRequestId: text("ai_request_id"),
  aiSourceProductId: text("ai_source_product_id"),
  productId: text("product_id").references(() => products.id, { onDelete: "set null" }),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_social_contents_queue").on(table.status, table.contentType, table.updatedAt), uniqueIndex("idx_social_contents_ai_request_unique").on(table.aiRequestId)]);

export const socialContentMedia = sqliteTable("social_content_media", {
  id: text("id").primaryKey(),
  contentId: text("content_id").notNull().references(() => socialContents.id, { onDelete: "cascade" }),
  photoId: text("photo_id").references(() => productPhotos.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").notNull(),
  editorialAltText: text("editorial_alt_text"),
}, (table) => [
  uniqueIndex("idx_social_media_photo_unique").on(table.contentId, table.photoId),
  uniqueIndex("idx_social_media_order_unique").on(table.contentId, table.sortOrder),
  index("idx_social_content_media_photo").on(table.photoId),
]);

/** Successful derivatives only. Immutable source ID deliberately has no photo FK. */
export const socialPreparedImages = sqliteTable("social_prepared_images", {
  id: text("id").primaryKey(),
  contentId: text("content_id").notNull().references(() => socialContents.id, { onDelete: "cascade" }),
  sourcePhotoId: text("source_photo_id").notNull(),
  sourceFingerprint: text("source_fingerprint").notNull(),
  recipeVersion: text("recipe_version").notNull(),
  outputPath: text("output_path").notNull(),
  // P5: sha256 of the protected-mode store derivative; NULL for legacy rows (never trusted in protected mode).
  outputSha256: text("output_sha256"),
}, (table) => [
  uniqueIndex("idx_social_prepared_images_identity").on(table.contentId, table.sourcePhotoId, table.sourceFingerprint, table.recipeVersion),
]);
/** Immutable Human Approval evidence; ordinary parent deletion is restricted. */
export const socialContentApprovals = sqliteTable("social_content_approvals", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  contentId: text("content_id").notNull().references(() => socialContents.id, { onDelete: "restrict" }),
  preparedImageId: text("prepared_image_id").notNull().references(() => socialPreparedImages.id, { onDelete: "restrict" }),
  contentVersion: integer("content_version").notNull(),
  approvedByAdminUserId: text("approved_by_admin_user_id").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
  approvedAt: text("approved_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  uniqueIndex("idx_social_content_approvals_request_unique").on(table.requestId),
]);

/** Immutable publishing intent, independent of provider execution. */
export const socialPublishIntents = sqliteTable("social_publish_intents", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  approvalId: text("approval_id").notNull().references(() => socialContentApprovals.id, { onDelete: "restrict" }),
  requestedByAdminUserId: text("requested_by_admin_user_id").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  uniqueIndex("idx_social_publish_intents_request_unique").on(table.requestId),
  uniqueIndex("idx_social_publish_intents_approval_unique").on(table.approvalId),
]);

/** Canonical requested time only; no execution state. */
export const socialPublishSchedules = sqliteTable("social_publish_schedules", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  publishIntentId: text("publish_intent_id").notNull().references(() => socialPublishIntents.id, { onDelete: "restrict" }),
  requestedPublicationAt: text("requested_publication_at").notNull(),
  requestedByAdminUserId: text("requested_by_admin_user_id").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  uniqueIndex("idx_social_publish_schedules_request_unique").on(table.requestId),
  uniqueIndex("idx_social_publish_schedules_intent_unique").on(table.publishIntentId),
]);

/** Durable handoff identity only; nullable execution references are reserved for later attachment. */
export const socialPublishScheduleExecutions = sqliteTable("social_publish_schedule_executions", {
  id: text("id").primaryKey(),
  scheduleId: text("schedule_id").notNull().references(() => socialPublishSchedules.id, { onDelete: "restrict" }),
  backgroundJobId: text("background_job_id").references(() => backgroundJobs.id, { onDelete: "restrict" }),
  instagramAttemptId: text("instagram_attempt_id").references(() => instagramPublishAttempts.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  uniqueIndex("idx_social_schedule_executions_schedule_unique").on(table.scheduleId),
  uniqueIndex("idx_social_schedule_executions_job_unique").on(table.backgroundJobId),
  uniqueIndex("idx_social_schedule_executions_attempt_unique").on(table.instagramAttemptId),
]);

/**
 * Analytics Phase 1G: point-in-time analytics history (see schema.sql). Never an operational
 * source of truth. observedAt = the time the metric represents; collectedAt = when it was stored.
 * numericValue is NULL whenever valueState is "unknown" or "not_applicable" - never zero-filled.
 */
export const analyticsRuns = sqliteTable("analytics_runs", {
  id: text("id").primaryKey(),
  runType: text("run_type").notNull(),
  sourceType: text("source_type").notNull(),
  sourceReference: text("source_reference").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  status: text("status").notNull(),
  observedAt: text("observed_at").notNull(),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
  metricCount: integer("metric_count").notNull().default(0),
  error: text("error"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
});
export const analyticsMetricSnapshots = sqliteTable("analytics_metric_snapshots", {
  id: text("id").primaryKey(),
  runId: text("run_id"),
  scopeType: text("scope_type").notNull(),
  scopeId: text("scope_id").notNull(),
  metricNamespace: text("metric_namespace").notNull(),
  metricKey: text("metric_key").notNull(),
  numericValue: real("numeric_value"),
  textValue: text("text_value"),
  valueState: text("value_state").notNull(),
  unit: text("unit").notNull(),
  sourceType: text("source_type").notNull(),
  sourceReference: text("source_reference").notNull(),
  observedAt: text("observed_at").notNull(),
  collectedAt: text("collected_at").notNull(),
  metadataJson: text("metadata_json"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  uniqueIndex("idx_analytics_snapshots_identity_unique").on(table.scopeType, table.scopeId, table.metricNamespace, table.metricKey, table.observedAt, table.sourceType, table.sourceReference),
  index("idx_analytics_snapshots_scope_metric_time").on(table.scopeType, table.scopeId, table.metricKey, table.observedAt),
  index("idx_analytics_snapshots_run").on(table.runId),
]);

/** Analytics Stage 3 PR-2: experiment registry (see schema.sql). Advisory only. */
export const analyticsExperiments = sqliteTable("analytics_experiments", {
  id: text("id").primaryKey(), title: text("title").notNull(), hypothesis: text("hypothesis").notNull(), domain: text("domain").notNull(), platform: text("platform"),
  evidenceStyle: text("evidence_style").notNull(), normalization: text("normalization").notNull(), primaryMetric: text("primary_metric").notNull(),
  primaryMetricDirection: text("primary_metric_direction").notNull(), minRelativeLift: real("min_relative_lift").notNull(), guardrailsJson: text("guardrails_json").notNull(),
  scopeJson: text("scope_json").notNull(), minDurationDays: integer("min_duration_days").notNull(), minObservationsPerVariant: integer("min_observations_per_variant").notNull(),
  sourceFindingId: text("source_finding_id"), status: text("status").notNull(), startedAt: text("started_at"), endedAt: text("ended_at"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
});
export const analyticsExperimentVariants = sqliteTable("analytics_experiment_variants", {
  id: text("id").primaryKey(), experimentId: text("experiment_id").notNull(), variantKey: text("variant_key").notNull(), description: text("description").notNull(),
  isControl: integer("is_control", { mode: "boolean" }).notNull().default(false),
}, (table) => [uniqueIndex("idx_experiment_variants_unique").on(table.experimentId, table.variantKey)]);
export const analyticsExperimentObservations = sqliteTable("analytics_experiment_observations", {
  id: text("id").primaryKey(), experimentId: text("experiment_id").notNull(), observationKey: text("observation_key").notNull(), variantKey: text("variant_key").notNull(),
  metricKey: text("metric_key").notNull(), value: real("value").notNull(), sampleSize: integer("sample_size").notNull(), observedAt: text("observed_at").notNull(),
  sourceReference: text("source_reference").notNull(), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [uniqueIndex("idx_experiment_observations_unique").on(table.experimentId, table.observationKey)]);
export const analyticsExperimentResults = sqliteTable("analytics_experiment_results", {
  experimentId: text("experiment_id").primaryKey(), resultState: text("result_state").notNull(), winningVariant: text("winning_variant"), confidenceLevel: text("confidence_level").notNull(),
  evidenceSummaryJson: text("evidence_summary_json").notNull(), decidedAt: text("decided_at").notNull(), revalidateBy: text("revalidate_by"),
});

/** Analytics Stage 3 PR-2: Knowledge Memory (see schema.sql). Never an operational source of truth. */
export const knowledgeResearchRuns = sqliteTable("knowledge_research_runs", {
  id: text("id").primaryKey(), periodKey: text("period_key").notNull(), provider: text("provider").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(),
  status: text("status").notNull(), startedAt: text("started_at").notNull(), completedAt: text("completed_at"), findingCount: integer("finding_count").notNull().default(0),
  error: text("error"), createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
});
export const knowledgeFindings = sqliteTable("knowledge_findings", {
  id: text("id").primaryKey(), fingerprint: text("fingerprint").notNull().unique(), firstRunId: text("first_run_id").notNull(), lastConfirmedRunId: text("last_confirmed_run_id").notNull(),
  topicDomain: text("topic_domain").notNull(), topic: text("topic").notNull(), claim: text("claim").notNull(), classification: text("classification").notNull(),
  category: text("category"), brand: text("brand"), productId: text("product_id"), platform: text("platform"), sourceUrl: text("source_url").notNull(),
  sourceDomain: text("source_domain").notNull(), sourceType: text("source_type").notNull(), sourceQuality: text("source_quality").notNull(), publishedAt: text("published_at"),
  collectedAt: text("collected_at").notNull(), lastConfirmedAt: text("last_confirmed_at").notNull(), confidence: text("confidence").notNull(),
  businessRelevance: text("business_relevance").notNull(), status: text("status").notNull(), reviewBy: text("review_by").notNull(), evidenceExcerpt: text("evidence_excerpt"),
  supersedesFindingId: text("supersedes_finding_id"), requiresNoctellaVerification: integer("requires_noctella_verification", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_knowledge_findings_domain").on(table.topicDomain, table.status)]);
export const knowledgeConflicts = sqliteTable("knowledge_conflicts", {
  id: text("id").primaryKey(), findingAId: text("finding_a_id").notNull(), findingBId: text("finding_b_id").notNull(), state: text("state").notNull(), notedAt: text("noted_at").notNull(),
}, (table) => [uniqueIndex("idx_knowledge_conflicts_pair").on(table.findingAId, table.findingBId)]);

/** Media Planning Agent (see schema.sql): owner-approved plans; execution stays in the Social Agent chain. */
export const mediaPlans = sqliteTable("media_plans", {
  id: text("id").primaryKey(), startDate: text("start_date").notNull(), endDate: text("end_date").notNull(), timezone: text("timezone").notNull(),
  status: text("status").notNull(), generatedAt: text("generated_at").notNull(), generatedBy: text("generated_by").notNull(), copySource: text("copy_source").notNull(),
  timeRecommendation: text("time_recommendation").notNull(), rationale: text("rationale").notNull(), approvedAt: text("approved_at"),
  approvedByAdminUserId: text("approved_by_admin_user_id"), rejectedAt: text("rejected_at"), scheduledAt: text("scheduled_at"),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
});
export const mediaPlanItems = sqliteTable("media_plan_items", {
  id: text("id").primaryKey(), planId: text("plan_id").notNull(), itemIndex: integer("item_index").notNull(), contentType: text("content_type").notNull(),
  postFormat: text("post_format").notNull(), productId: text("product_id").notNull(), photoIdsJson: text("photo_ids_json").notNull(), heroPhotoId: text("hero_photo_id").notNull(),
  plannedAt: text("planned_at").notNull(), timeBasis: text("time_basis").notNull(), caption: text("caption").notNull(), hashtagsJson: text("hashtags_json").notNull(),
  hook: text("hook"), frameTextsJson: text("frame_texts_json"), finalFrameText: text("final_frame_text"), reelAssetPath: text("reel_asset_path"), reelAssetStatus: text("reel_asset_status"),
  rationale: text("rationale").notNull(), status: text("status").notNull(), socialContentId: text("social_content_id"), preparedImageId: text("prepared_image_id"),
  socialApprovalId: text("social_approval_id"), publishIntentId: text("publish_intent_id"), publishScheduleId: text("publish_schedule_id"),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [uniqueIndex("idx_media_plan_items_plan_index").on(table.planId, table.itemIndex)]);

/**
 * PHASE-2A: invoice intake foundation (PostgreSQL 0046). A cost set groups the invoices (auction, transport,
 * forwarder) that together make up the cost of one lot/purchase; each uploaded file is one invoice_intakes row.
 * Money follows the purchases convention (real). invoice_cost_set_items is created now and filled in 2C.
 */
export const invoiceCostSets = sqliteTable("invoice_cost_sets", {
  id: text("id").primaryKey(), status: text("status").notNull().default("open"), title: text("title").notNull(), purchaseId: text("purchase_id"), approvedBy: text("approved_by"), approvedAt: text("approved_at"), notes: text("notes"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_invoice_cost_sets_status").on(table.status, table.createdAt)]);
export const invoiceIntakes = sqliteTable("invoice_intakes", {
  id: text("id").primaryKey(), costSetId: text("cost_set_id").notNull(), invoiceType: text("invoice_type").notNull(), status: text("status").notNull().default("uploaded"),
  fileRelativePath: text("file_relative_path").notNull(), fileSha256: text("file_sha256").notNull(), fileSizeBytes: integer("file_size_bytes").notNull(), fileMime: text("file_mime").notNull(), originalFilenameSanitized: text("original_filename_sanitized"),
  supplierName: text("supplier_name"), supplierVatNumber: text("supplier_vat_number"), platform: text("platform"), invoiceNumber: text("invoice_number"), issueDate: text("issue_date"), paidDate: text("paid_date"),
  currency: text("currency"), totalOriginal: real("total_original"), vatNote: text("vat_note"), reverseCharge: integer("reverse_charge", { mode: "boolean" }), lotNumbers: text("lot_numbers"), extractionJson: text("extraction_json"), editsJson: text("edits_json"),
  fxRate: real("fx_rate"), fxRateDate: text("fx_rate_date"), fxSource: text("fx_source"), bankDebitEur: real("bank_debit_eur"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [uniqueIndex("idx_invoice_intakes_set_sha256").on(table.costSetId, table.fileSha256), index("idx_invoice_intakes_set").on(table.costSetId, table.createdAt)]);
export const invoiceCostSetItems = sqliteTable("invoice_cost_set_items", {
  id: text("id").primaryKey(), costSetId: text("cost_set_id").notNull(), productId: text("product_id").notNull(), valueWeightEur: real("value_weight_eur"), weightSource: text("weight_source"),
  allocLotEur: real("alloc_lot_eur"), allocHammerFeeEur: real("alloc_hammer_fee_eur"), allocPremiumEur: real("alloc_premium_eur"), allocTransportEur: real("alloc_transport_eur"), allocForwarderEur: real("alloc_forwarder_eur"), allocFxDiffEur: real("alloc_fx_diff_eur"), allocTotalEur: real("alloc_total_eur"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [uniqueIndex("idx_invoice_cost_set_items_set_product").on(table.costSetId, table.productId)]);

export const ebayStatementImports = sqliteTable("ebay_statement_imports", {
  id: text("id").primaryKey(), fileSha256: text("file_sha256").notNull(), seller: text("seller"), periodStart: text("period_start"), periodEnd: text("period_end"),
  insertedCount: integer("inserted_count").notNull(), updatedCount: integer("updated_count").notNull(), unchangedCount: integer("unchanged_count").notNull(),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
});
export const ebayStatementRows = sqliteTable("ebay_statement_rows", {
  id: text("id").primaryKey(), rowType: text("row_type").notNull(), transactionDate: text("transaction_date").notNull(),
  orderNumber: text("order_number"), transactionId: text("transaction_id"), referenceId: text("reference_id"), itemId: text("item_id"), title: text("title"), customLabel: text("custom_label"), shipCountry: text("ship_country"), shipCity: text("ship_city"), quantity: integer("quantity"),
  itemSubtotalUsd: real("item_subtotal_usd").notNull().default(0), shippingUsd: real("shipping_usd").notNull().default(0), ebayTaxUsd: real("ebay_tax_usd").notNull().default(0), feesUsd: real("fees_usd").notNull().default(0), grossUsd: real("gross_usd").notNull().default(0), netEur: real("net_eur").notNull().default(0),
  exchangeRate: real("exchange_rate"), fundsStatus: text("funds_status"), payoutId: text("payout_id"), payoutDate: text("payout_date"), description: text("description"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_ebay_statement_rows_date").on(table.transactionDate, table.rowType), index("idx_ebay_statement_rows_order").on(table.orderNumber)]);

export const marketplaceReportSales = sqliteTable("marketplace_report_sales", {
  id: text("id").primaryKey(), channel: text("channel").notNull(), sourceRowId: text("source_row_id").notNull(), saleDate: text("sale_date").notNull(), decision: text("decision").notNull(), currency: text("currency").notNull(),
  orderNumber: text("order_number"), title: text("title"), customLabel: text("custom_label"), listingId: text("listing_id"), productId: text("product_id"), matchMethod: text("match_method"), internalOrderId: text("internal_order_id"), marketplaceOrderId: text("marketplace_order_id"), shipCountry: text("ship_country"), shipCity: text("ship_city"),
  itemSubtotal: real("item_subtotal"), shipping: real("shipping"), fxRate: real("fx_rate"), subtotalEur: real("subtotal_eur"), shippingEur: real("shipping_eur"), marketplaceFeeEur: real("marketplace_fee_eur"), adFeeEur: real("ad_fee_eur"),
  createdAt: text("created_at").notNull().default(sql`(CURRENT_TIMESTAMP)`), updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_marketplace_report_sales_channel_date").on(table.channel, table.saleDate), index("idx_marketplace_report_sales_order").on(table.internalOrderId)]);
