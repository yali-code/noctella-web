import { pgTable, text, integer, numeric, boolean, timestamp, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const postgresTypeMappings = { id: "text primary key", text: "text", integer: "integer", boolean: "boolean", timestamp: "timestamptz", json: "jsonb", money: "numeric(12,2)", decimal: "numeric(18,6)" };
export const migrationTransformations = ["boolean integer → boolean","text timestamps → timestamptz","JSON-encoded text → jsonb","numeric real → numeric/decimal for money and quantity cost fields","empty string vs null normalization without fake values","case-sensitive uniqueness reviewed for invoice number, SKU, ERP references and idempotency keys"];
export const schemaVersion = "sprint-24-postgres-foundation";
export const categories = pgTable("categories", {
  id: text("id").primaryKey().notNull(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  parentId: text("parent_id"),
  displayImageUrl: text("display_image_url"),
  seoTitle: text("seo_title"),
  metaDescription: text("meta_description"),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: integer("is_active").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const categorySkuCodes = pgTable("category_sku_codes", {
  categoryId: text("category_id").primaryKey(),
  parentCategoryId: text("parent_category_id"),
  code: text("code").notNull(),
});

export const collections = pgTable("collections", {
  id: text("id").primaryKey().notNull(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  coverImageUrl: text("cover_image_url"),
  seoTitle: text("seo_title"),
  metaDescription: text("meta_description"),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: integer("is_active").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const products = pgTable("products", {
  id: text("id").primaryKey().notNull(),
  erpReferenceId: text("erp_reference_id"),
  sku: text("sku").notNull().unique(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  type: text("type").notNull(),
  status: text("status").notNull(),
  salePausedAt: timestamp("sale_paused_at", { withTimezone: true }),
  categoryId: text("category_id"),
  collectionId: text("collection_id"),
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
  lengthValue: numeric("length_value", { precision: 18, scale: 6 }),
  widthValue: numeric("width_value", { precision: 18, scale: 6 }),
  heightValue: numeric("height_value", { precision: 18, scale: 6 }),
  dimensionUnit: text("dimension_unit"),
  weightValue: numeric("weight_value", { precision: 18, scale: 6 }),
  // Sprint 148: corrected from numeric(18,6) to text - weightUnit has always carried the
  // application/shared "kg"|"lb" string enum contract (see enums/weightUnit.ts), matching
  // schema.sqlite.ts's own weight_unit text column exactly. See
  // db/postgres-migrations/0017_sprint148_weightunit_text_correction.sql for the forward,
  // data-preserving migration - this declaration is the target shape that migration produces.
  weightUnit: text("weight_unit"),
  stockQuantity: integer("stock_quantity").notNull().default(1),
  lotItemCount: integer("lot_item_count"),
  purchaseCost: numeric("purchase_cost", { precision: 18, scale: 6 }),
  purchaseCurrency: text("purchase_currency"),
  internalNotes: text("internal_notes"),
  // Sprint 137: nullable for parity with schema.sqlite.ts - see that file's doc comment.
  priceEur: numeric("price_eur", { precision: 18, scale: 6 }),
  priceUsd: numeric("price_usd", { precision: 18, scale: 6 }),
  minOfferPrice: numeric("min_offer_price", { precision: 18, scale: 6 }),
  videoUrl: text("video_url"),
  shippingProfile: text("shipping_profile"),
  shippingNote: text("shipping_note"),
  customsWarning: integer("customs_warning").notNull().default(0),
  seoTitle: text("seo_title"),
  metaDescription: text("meta_description"),
  keywords: text("keywords"),
  isFeatured: integer("is_featured").notNull().default(0),
  allowMakeOffer: integer("allow_make_offer").notNull().default(0),
  allowCashOnDelivery: integer("allow_cash_on_delivery").notNull().default(0),
  showInArchiveAfterSale: integer("show_in_archive_after_sale").notNull().default(0),
  ebayTitle: text("ebay_title"),
  ebaySubtitle: text("ebay_subtitle"),
  ebayDescription: text("ebay_description"),
  ebayConditionDescription: text("ebay_condition_description"),
  ebayCategory: text("ebay_category"),
  ebayItemSpecifics: text("ebay_item_specifics"),
  ebayListingPriceEur: numeric("ebay_listing_price_eur", { precision: 18, scale: 6 }),
  ebayListingStatus: text("ebay_listing_status"),
  etsyTitle: text("etsy_title"),
  etsyDescription: text("etsy_description"),
  etsyTags: text("etsy_tags"),
  etsyMaterials: text("etsy_materials"),
  etsyStyle: text("etsy_style"),
  etsyOccasion: text("etsy_occasion"),
  etsyListingPriceEur: numeric("etsy_listing_price_eur", { precision: 18, scale: 6 }),
  etsyListingStatus: text("etsy_listing_status"),
  // Etsy listing form parity (Phase 1) - all nullable; see postgres-migrations/0039_etsy_listing_form_parity.sql
  etsyTaxonomyId: text("etsy_taxonomy_id"),
  etsyShopSectionId: text("etsy_shop_section_id"),
  etsyQuantity: integer("etsy_quantity"),
  etsySku: text("etsy_sku"),
  etsyWhoMade: text("etsy_who_made"),
  etsyIsSupply: boolean("etsy_is_supply"),
  etsyWhenMade: text("etsy_when_made"),
  etsyVintageYear: integer("etsy_vintage_year"),
  etsyShippingProfileId: text("etsy_shipping_profile_id"),
  etsyProcessingProfileId: text("etsy_processing_profile_id"),
  etsyReturnPolicyId: text("etsy_return_policy_id"),
  etsyRenewalOption: text("etsy_renewal_option"),
  etsyFeatured: boolean("etsy_featured"),
  etsyAdsOptIn: boolean("etsy_ads_opt_in"),
  etsyRestockRequests: boolean("etsy_restock_requests"),
  etsyGpsrManufacturerName: text("etsy_gpsr_manufacturer_name"),
  etsyGpsrManufacturerAddress: text("etsy_gpsr_manufacturer_address"),
  etsyGpsrManufacturerContact: text("etsy_gpsr_manufacturer_contact"),
  etsyGpsrResponsiblePersonName: text("etsy_gpsr_responsible_person_name"),
  etsyGpsrResponsiblePersonAddress: text("etsy_gpsr_responsible_person_address"),
  etsyGpsrResponsiblePersonContact: text("etsy_gpsr_responsible_person_contact"),
  etsyGpsrSafetyInformation: text("etsy_gpsr_safety_information"),
  etsyConsumerGuaranteeInfo: text("etsy_consumer_guarantee_info"),
  wooProductName: text("woo_product_name"),
  wooShortDescription: text("woo_short_description"),
  wooLongDescription: text("woo_long_description"),
  wooSlug: text("woo_slug"),
  wooSeoTitle: text("woo_seo_title"),
  wooMetaDescription: text("woo_meta_description"),
  wooFocusKeyword: text("woo_focus_keyword"),
  wooListingPriceEur: numeric("woo_listing_price_eur", { precision: 18, scale: 6 }),
  wooListingStatus: text("woo_listing_status"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const productPhotos = pgTable("product_photos", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  url: text("url").notNull(),
  thumbnailUrl: text("thumbnail_url").notNull(),
  altText: text("alt_text"),
  sortOrder: integer("sort_order").notNull().default(0),
  isPrimary: integer("is_primary").notNull().default(0),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  processingStatus: text("processing_status").notNull().default("Ready"),
  storageKey: text("storage_key"),
  thumbnailStorageKey: text("thumbnail_storage_key"),
  processingErrorCode: text("processing_error_code"),
  processingUpdatedAt: timestamp("processing_updated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});


export const outboxEvents = pgTable("outbox_events", {
  id: text("id").primaryKey().notNull(),
  eventType: text("event_type").notNull(),
  aggregateType: text("aggregate_type").notNull(),
  aggregateId: text("aggregate_id"),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  payload: jsonb("payload").notNull(),
  status: text("status").notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  availableAt: timestamp("available_at", { withTimezone: true }).notNull(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  lockedBy: text("locked_by"),
  lastErrorCode: text("last_error_code"),
  lastErrorMessage: text("last_error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  deadLetteredAt: timestamp("dead_lettered_at", { withTimezone: true }),
}, (table) => [
  index("idx_outbox_events_due").on(table.status, table.availableAt),
  index("idx_outbox_events_type").on(table.eventType),
  index("idx_outbox_events_aggregate").on(table.aggregateType, table.aggregateId),
  index("idx_outbox_events_locked").on(table.lockedAt),
]);

export const outboxAttempts = pgTable("outbox_attempts", {
  id: text("id").primaryKey().notNull(),
  outboxEventId: text("outbox_event_id").notNull(),
  attemptNumber: integer("attempt_number").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  result: text("result").notNull(),
  safeErrorCode: text("safe_error_code"),
  safeErrorMessage: text("safe_error_message"),
}, (table) => [index("idx_outbox_attempts_event").on(table.outboxEventId)]);

export const productImages = pgTable("product_images", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  url: text("url").notNull(),
  altText: text("alt_text"),
  sortOrder: integer("sort_order").notNull().default(0),
  isPrimary: integer("is_primary").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const aiListingDrafts = pgTable("ai_listing_drafts", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  status: text("status").notNull(),
  generatedTitle: text("generated_title"),
  generatedDescription: text("generated_description"),
  generatedStory: text("generated_story"),
  generatedConditionDescription: text("generated_condition_description"),
  suggestedCategoryId: text("suggested_category_id"),
  suggestedCollectionId: text("suggested_collection_id"),
  suggestedEurPrice: numeric("suggested_eur_price", { precision: 18, scale: 6 }),
  suggestedUsdPrice: numeric("suggested_usd_price", { precision: 18, scale: 6 }),
  suggestedMinimumOfferPrice: numeric("suggested_minimum_offer_price", { precision: 18, scale: 6 }),
  seoTitle: text("seo_title"),
  metaDescription: text("meta_description"),
  keywords: text("keywords"),
  shippingNote: text("shipping_note"),
  customsWarning: integer("customs_warning"),
  aiConfidenceScore: numeric("ai_confidence_score", { precision: 18, scale: 6 }),
  aiModel: text("ai_model"),
  generationPromptVersion: text("generation_prompt_version"),
  // Sprint 89: same column type as products.updated_at above (timestamp with
  // time zone, default Drizzle runtime representation) so a value copied
  // directly from products.updatedAt round-trips without a type mismatch.
  baseProductUpdatedAt: timestamp("base_product_updated_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  reviewedByAdminUserId: text("reviewed_by_admin_user_id"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

/**
 * Sprint 90: AI Product Intake foundation - a separate aggregate from
 * ai_listing_drafts above (no dependency, no shared table). resultProductId
 * is always null in Sprint 90; reserved for a future Sprint 94 apply
 * transaction, deliberately no foreign-key constraint per approved
 * architecture.
 */
export const aiProductIntakes = pgTable("ai_product_intakes", {
  id: text("id").primaryKey().notNull(),
  status: text("status").notNull().default("open"),
  createdByAdminUserId: text("created_by_admin_user_id").notNull(),
  resultProductId: text("result_product_id").unique(),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelledByAdminUserId: text("cancelled_by_admin_user_id"),
  cancellationReason: text("cancellation_reason"),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  appliedByAdminUserId: text("applied_by_admin_user_id"),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  finalizedByAdminUserId: text("finalized_by_admin_user_id"),
  declaredCondition: text("declared_condition"),
  testNote: text("test_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_ai_product_intakes_status").on(table.status)]);

/**
 * Sprint 91: AI Intake Photo foundation - a separate, minimal, private
 * staged-photo concept for AiProductIntake. Fully independent of
 * productPhotos (no shared table, storage lifecycle, or promotion logic).
 * No foreign-key constraint, matching the no-FK convention above.
 */
export const aiIntakePhotos = pgTable("ai_intake_photos", {
  id: text("id").primaryKey().notNull(),
  intakeId: text("intake_id").notNull(),
  storageKey: text("storage_key").notNull(),
  originalFilename: text("original_filename").notNull(),
  createdByAdminUserId: text("created_by_admin_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_ai_intake_photos_intake").on(table.intakeId)]);

/**
 * Sprint 93: AI Intake Field Review foundation - one durable current
 * proposal per intake (unique intakeId). No foreign key, matching the
 * no-FK convention above.
 */
export const aiIntakeProposals = pgTable("ai_intake_proposals", {
  id: text("id").primaryKey().notNull(),
  intakeId: text("intake_id").notNull().unique(),
  suggestedTitle: text("suggested_title"),
  suggestedDescription: text("suggested_description"),
  suggestedKeywords: text("suggested_keywords"),
  confidenceScore: numeric("confidence_score", { precision: 18, scale: 6 }),
  // Sprint 106: expanded AI Full Product Analysis suggestion fields - see
  // schema.sqlite.ts's identical block for the full rationale.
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
  suggestedPriceEur: numeric("suggested_price_eur", { precision: 18, scale: 6 }),
  titleDecision: text("title_decision").notNull().default("pending"),
  titleValue: text("title_value"),
  titleReviewedByAdminUserId: text("title_reviewed_by_admin_user_id"),
  titleReviewedAt: timestamp("title_reviewed_at", { withTimezone: true }),
  descriptionDecision: text("description_decision").notNull().default("pending"),
  descriptionValue: text("description_value"),
  descriptionReviewedByAdminUserId: text("description_reviewed_by_admin_user_id"),
  descriptionReviewedAt: timestamp("description_reviewed_at", { withTimezone: true }),
  keywordsDecision: text("keywords_decision").notNull().default("pending"),
  keywordsValue: text("keywords_value"),
  keywordsReviewedByAdminUserId: text("keywords_reviewed_by_admin_user_id"),
  keywordsReviewedAt: timestamp("keywords_reviewed_at", { withTimezone: true }),
  photoSetFingerprint: text("photo_set_fingerprint").notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull(),
  providerName: text("provider_name").notNull(),
  promptVersion: text("prompt_version").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

/**
 * Sprint 106: a single persisted counter row (id="product_sku") that is the
 * sole source of truth for the next system-generated Product SKU
 * (NOC-000001, NOC-000002, ...) - see
 * repositories/product-write/drizzle.ts's allocateNextProductSkuInTransaction.
 * Narrowly scoped to this one purpose, not a generic sequence facility.
 */
export const productSkuSequence = pgTable("product_sku_sequence", {
  id: text("id").primaryKey().notNull(),
  nextValue: integer("next_value").notNull(),
});

export const offers = pgTable("offers", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  offeredAmount: numeric("offered_amount", { precision: 18, scale: 6 }).notNull(),
  currency: text("currency").notNull(),
  message: text("message"),
  status: text("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const orders = pgTable("orders", {
  id: text("id").primaryKey().notNull(),
  orderNumber: text("order_number").notNull().unique(),
  orderDraftId: text("order_draft_id").unique(),
  offerId: text("offer_id").unique(),
  customerId: text("customer_id"),
  guestEmail: text("guest_email").notNull(),
  status: text("status").notNull(),
  paymentStatus: text("payment_status").notNull(),
  paymentProvider: text("payment_provider"),
  paymentReference: text("payment_reference"),
  subtotalAmount: numeric("subtotal_amount", { precision: 18, scale: 6 }).notNull(),
  shippingAmount: numeric("shipping_amount", { precision: 18, scale: 6 }).notNull().default("0"),
  taxAmount: numeric("tax_amount", { precision: 18, scale: 6 }).notNull().default("0"),
  totalAmount: numeric("total_amount", { precision: 18, scale: 6 }).notNull(),
  currency: text("currency").notNull(),
  billingAddress: jsonb("billing_address").notNull(),
  shippingAddress: jsonb("shipping_address").notNull(),
  notes: text("notes"),
  // Sprint 134: immutable checkout-time shipping-method snapshot - see schema.sqlite.ts's orders table for the full rationale.
  shippingMethodId: text("shipping_method_id"),
  shippingMethodLabel: text("shipping_method_label"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const orderItems = pgTable("order_items", {
  id: text("id").primaryKey().notNull(),
  orderId: text("order_id").notNull(),
  productId: text("product_id").notNull(),
  productSku: text("product_sku").notNull(),
  productTitle: text("product_title").notNull(),
  productSlug: text("product_slug").notNull(),
  productType: text("product_type").notNull(),
  productImageUrl: text("product_image_url"),
  quantity: integer("quantity").notNull().default(1),
  unitPrice: numeric("unit_price", { precision: 18, scale: 6 }).notNull(),
  totalPrice: numeric("total_price", { precision: 18, scale: 6 }).notNull(),
  currency: text("currency").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const payments = pgTable("payments", {
  id: text("id").primaryKey().notNull(),
  orderId: text("order_id"),
  provider: text("provider").notNull(),
  providerReference: text("provider_reference"),
  providerTransactionReference: text("provider_transaction_reference"),
  status: text("status").notNull(),
  amount: numeric("amount", { precision: 18, scale: 6 }).notNull(),
  expectedAmountCents: integer("expected_amount_cents"),
  currency: text("currency").notNull().default("EUR"),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  safeMetadata: jsonb("safe_metadata"),
  checkoutSnapshot: jsonb("checkout_snapshot"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [
  uniqueIndex("idx_payments_provider_reference_unique").on(table.provider, table.providerReference).where(sql`provider_reference IS NOT NULL`),
  uniqueIndex("idx_payments_provider_transaction_unique").on(table.provider, table.providerTransactionReference).where(sql`provider_transaction_reference IS NOT NULL`),
  uniqueIndex("idx_payments_order_unique").on(table.orderId).where(sql`order_id IS NOT NULL`),
]);

export const paymentEvents = pgTable("payment_events", { id:text("id").primaryKey().notNull(), provider:text("provider").notNull(), providerEventId:text("provider_event_id").notNull(), eventType:text("event_type").notNull(), paymentId:text("payment_id"), status:text("status").notNull(), resultClassification:text("result_classification"), errorCode:text("error_code"), createdAt:timestamp("created_at",{withTimezone:true}).notNull().default(sql`now()`), updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().default(sql`now()`) }, table=>[uniqueIndex("idx_payment_events_provider_event_unique").on(table.provider,table.providerEventId),index("idx_payment_events_payment").on(table.paymentId)]);

export const stockMovements = pgTable("stock_movements", {
  id: text("id").primaryKey().notNull(),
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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const marketplaceConnections = pgTable("marketplace_connections", {
  id: text("id").primaryKey().notNull(),
  channel: text("channel").notNull(),
  accountLabel: text("account_label").notNull(),
  externalAccountId: text("external_account_id"),
  encryptedAccessToken: text("encrypted_access_token"),
  encryptedRefreshToken: text("encrypted_refresh_token"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  scopes: text("scopes"),
  status: text("status").notNull(),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_marketplace_connections_channel_account").on(table.channel, table.accountLabel)]);
export const instagramPublishAttempts = pgTable("instagram_publish_attempts", {
  id: text("id").primaryKey().notNull(),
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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
  publishedAt: timestamp("published_at", { withTimezone: true }),
}, (table) => [
  index("idx_instagram_attempts_connection").on(table.connectionId, table.createdAt),
  uniqueIndex("idx_instagram_attempts_approval_unique").on(table.approvalId),
]);

export const publishJobs = pgTable("publish_jobs", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  channel: text("channel").notNull(),
  status: text("status").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  payloadSnapshot: jsonb("payload_snapshot").notNull(),
  externalListingId: text("external_listing_id"),
  externalListingUrl: text("external_listing_url"),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const publishAttempts = pgTable("publish_attempts", {
  id: text("id").primaryKey().notNull(),
  publishJobId: text("publish_job_id").notNull(),
  attemptNumber: integer("attempt_number").notNull(),
  requestSnapshot: jsonb("request_snapshot").notNull(),
  responseSnapshot: jsonb("response_snapshot"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const externalListings = pgTable("external_listings", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  channel: text("channel").notNull(),
  connectionId: text("connection_id").notNull(),
  externalListingId: text("external_listing_id").notNull(),
  externalListingUrl: text("external_listing_url"),
  externalStatus: text("external_status").notNull(),
  payloadSnapshot: jsonb("payload_snapshot").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_external_listings_channel_external").on(table.channel, table.externalListingId)]);
export const productLifecycleOperations = pgTable("product_lifecycle_operations", {
  id: text("id").primaryKey().notNull(), productId: text("product_id").notNull(), action: text("action").notNull(), status: text("status").notNull(), reason: text("reason"), previousProductStatus: text("previous_product_status").notNull(), targetSnapshot: jsonb("target_snapshot").notNull(), targetResults: jsonb("target_results").notNull(), actorAdminUserId: text("actor_admin_user_id").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`), completedAt: timestamp("completed_at", { withTimezone: true }),
}, (table) => [index("idx_product_lifecycle_product").on(table.productId), uniqueIndex("idx_product_lifecycle_one_processing").on(table.productId).where(sql`status = 'processing'`)]);

export const marketplaceWebhookEvents = pgTable("marketplace_webhook_events", {
  id: text("id").primaryKey().notNull(),
  channel: text("channel").notNull(),
  externalEventId: text("external_event_id").notNull(),
  eventType: text("event_type").notNull(),
  status: text("status").notNull(),
  signatureValid: integer("signature_valid").notNull().default(0),
  payloadSnapshot: jsonb("payload_snapshot").notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastError: text("last_error"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_webhook_channel_external").on(table.channel, table.externalEventId)]);

export const marketplaceOrders = pgTable("marketplace_orders", {
  id: text("id").primaryKey().notNull(),
  channel: text("channel").notNull(),
  externalOrderId: text("external_order_id").notNull(),
  externalOrderNumber: text("external_order_number"),
  marketplaceConnectionId: text("marketplace_connection_id").notNull(),
  internalOrderId: text("internal_order_id"),
  status: text("status").notNull(),
  importStatus: text("import_status").notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastError: text("last_error"),
  lastErrorType: text("last_error_type"),
  retryable: integer("retryable").notNull().default(1),
  currency: text("currency").notNull(),
  subtotal: numeric("subtotal", { precision: 18, scale: 6 }).notNull(),
  shipping: numeric("shipping", { precision: 18, scale: 6 }).notNull().default("0"),
  tax: numeric("tax", { precision: 18, scale: 6 }).notNull().default("0"),
  total: numeric("total", { precision: 18, scale: 6 }).notNull(),
  buyerEmail: text("buyer_email"),
  buyerName: text("buyer_name"),
  shippingAddressSnapshot: jsonb("shipping_address_snapshot"),
  billingAddressSnapshot: jsonb("billing_address_snapshot"),
  rawPayloadSnapshot: jsonb("raw_payload_snapshot").notNull(),
  orderedAt: timestamp("ordered_at", { withTimezone: true }).notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_marketplace_orders_channel_external").on(table.channel, table.externalOrderId)]);

export const marketplaceOrderItems = pgTable("marketplace_order_items", {
  id: text("id").primaryKey().notNull(),
  marketplaceOrderId: text("marketplace_order_id").notNull(),
  externalOrderItemId: text("external_order_item_id"),
  externalListingId: text("external_listing_id"),
  productId: text("product_id"),
  sku: text("sku"),
  titleSnapshot: text("title_snapshot").notNull(),
  quantity: integer("quantity").notNull(),
  unitPrice: numeric("unit_price", { precision: 18, scale: 6 }).notNull(),
  lineTotal: numeric("line_total", { precision: 18, scale: 6 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const marketplaceSyncRuns = pgTable("marketplace_sync_runs", {
  id: text("id").primaryKey().notNull(),
  channel: text("channel").notNull(),
  syncType: text("sync_type").notNull(),
  status: text("status").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  processedCount: integer("processed_count").notNull().default(0),
  successCount: integer("success_count").notNull().default(0),
  failureCount: integer("failure_count").notNull().default(0),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const marketplaceImportAttempts = pgTable("marketplace_import_attempts", {
  id: text("id").primaryKey().notNull(),
  marketplaceOrderId: text("marketplace_order_id").notNull(),
  attemptNumber: integer("attempt_number").notNull(),
  status: text("status").notNull(),
  errorType: text("error_type"),
  errorMessage: text("error_message"),
  retryable: integer("retryable").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const backgroundJobs = pgTable("background_jobs", {
  id: text("id").primaryKey().notNull(),
  type: text("type").notNull(),
  status: text("status").notNull(),
  channel: text("channel"),
  productId: text("product_id"),
  externalListingId: text("external_listing_id"),
  payloadSnapshot: jsonb("payload_snapshot").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  priority: integer("priority").notNull().default(0),
  attemptCount: integer("attempt_count").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  runAfter: timestamp("run_after", { withTimezone: true }).notNull(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  lockedBy: text("locked_by"),
  claimToken: text("claim_token"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (table) => [
  uniqueIndex("idx_background_jobs_idempotency").on(table.idempotencyKey),
  index("idx_background_jobs_status_run").on(table.status, table.runAfter, table.priority),
  index("idx_background_jobs_type").on(table.type),
  index("idx_background_jobs_channel").on(table.channel),
  index("idx_background_jobs_product").on(table.productId),
  index("idx_background_jobs_external_listing").on(table.externalListingId),
]);

export const marketplaceInventorySnapshots = pgTable("marketplace_inventory_snapshots", {
  id: text("id").primaryKey().notNull(), channel: text("channel").notNull(), productId: text("product_id").notNull(), externalListingId: text("external_listing_id").notNull(), localStock: integer("local_stock").notNull(), marketplaceStock: integer("marketplace_stock").notNull(), capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_inventory_snapshots_listing").on(table.channel, table.externalListingId, table.capturedAt), index("idx_inventory_snapshots_product").on(table.productId, table.capturedAt)]);

export const stockSyncConflicts = pgTable("stock_sync_conflicts", {
  id: text("id").primaryKey().notNull(), channel: text("channel").notNull(), productId: text("product_id"), externalListingId: text("external_listing_id"), conflictType: text("conflict_type").notNull(), status: text("status").notNull(), localStock: integer("local_stock"), marketplaceStock: integer("marketplace_stock"), detailsSnapshot: jsonb("details_snapshot"), resolution: text("resolution"), detectedAt: timestamp("detected_at", { withTimezone: true }).notNull(), resolvedAt: timestamp("resolved_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_stock_sync_conflicts_open").on(table.status, table.channel, table.productId), index("idx_stock_sync_conflicts_listing").on(table.externalListingId)]);

export const stockSyncAudit = pgTable("stock_sync_audit", {
  id: text("id").primaryKey().notNull(), jobId: text("job_id"), channel: text("channel").notNull(), productId: text("product_id").notNull(), externalListingId: text("external_listing_id"), previousMarketplaceStock: integer("previous_marketplace_stock"), requestedMarketplaceStock: integer("requested_marketplace_stock").notNull(), confirmedMarketplaceStock: integer("confirmed_marketplace_stock"), resultStatus: text("result_status").notNull(), errorCode: text("error_code"), errorMessage: text("error_message"), orderId: text("order_id"), idempotencyKey: text("idempotency_key"), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_stock_sync_audit_job").on(table.jobId), index("idx_stock_sync_audit_listing").on(table.channel, table.externalListingId, table.createdAt)]);

export const shipments = pgTable("shipments", {
  id: text("id").primaryKey().notNull(),
  orderId: text("order_id").notNull(),
  marketplaceOrderId: text("marketplace_order_id"),
  channel: text("channel"),
  carrierCode: text("carrier_code").notNull(),
  customCarrierName: text("custom_carrier_name"),
  trackingNumber: text("tracking_number"),
  trackingUrl: text("tracking_url"),
  status: text("status").notNull(),
  shippingCost: numeric("shipping_cost", { precision: 18, scale: 6 }).notNull().default("0"),
  currency: text("currency").notNull().default("EUR"),
  shippedAt: timestamp("shipped_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  returnedAt: timestamp("returned_at", { withTimezone: true }),
  externalFulfillmentId: text("external_fulfillment_id"),
  marketplaceFulfillmentStatus: text("marketplace_fulfillment_status"),
  lastError: text("last_error"),
  customsSnapshot: jsonb("customs_snapshot"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const shipmentItems = pgTable("shipment_items", {
  id: text("id").primaryKey().notNull(),
  shipmentId: text("shipment_id").notNull(),
  orderItemId: text("order_item_id").notNull(),
  quantity: integer("quantity").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const shipmentEvents = pgTable("shipment_events", {
  id: text("id").primaryKey().notNull(),
  shipmentId: text("shipment_id").notNull(),
  eventType: text("event_type").notNull(),
  previousStatus: text("previous_status"),
  newStatus: text("new_status"),
  payloadSnapshot: jsonb("payload_snapshot"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  idempotencyKey: text("idempotency_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const shipmentTrackingUpdates = pgTable("shipment_tracking_updates", {
  id: text("id").primaryKey().notNull(),
  shipmentId: text("shipment_id").notNull(),
  source: text("source").notNull(),
  externalStatus: text("external_status"),
  normalizedStatus: text("normalized_status"),
  location: text("location"),
  description: text("description"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }),
  payloadSnapshot: jsonb("payload_snapshot"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const saleFinancials = pgTable("sale_financials", {
  id: numeric("id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});
export const saleCompletionExecutions = pgTable("sale_completion_executions", {
  idempotencyKey: text("idempotency_key").primaryKey().notNull(),
  payloadFingerprint: text("payload_fingerprint").notNull(),
  saleId: text("sale_id").notNull(),
  resultPayload: jsonb("result_payload").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_sale_completion_executions_sale_unique").on(table.saleId)]);

export const returnRequests = pgTable("return_requests", { id: text("id").primaryKey().notNull(), orderId: text("order_id").notNull(), marketplaceOrderId: text("marketplace_order_id"), shipmentId: text("shipment_id"), channel: text("channel"), externalReturnId: text("external_return_id"), externalReturnNumber: text("external_return_number"), externalReference: text("external_reference"), idempotencyKey: text("idempotency_key"), status: text("status").notNull(), reason: text("reason").notNull(), reasonDetails: text("reason_details"), requestedResolution: text("requested_resolution").notNull(), approvedResolution: text("approved_resolution"), buyerMessage: text("buyer_message"), internalNote: text("internal_note"), requestedAt: timestamp("requested_at", { withTimezone: true }).notNull(), authorizedAt: timestamp("authorized_at", { withTimezone: true }), receivedAt: timestamp("received_at", { withTimezone: true }), inspectedAt: timestamp("inspected_at", { withTimezone: true }), completedAt: timestamp("completed_at", { withTimezone: true }), cancelledAt: timestamp("cancelled_at", { withTimezone: true }), returnCarrierCode: text("return_carrier_code"), returnTrackingNumber: text("return_tracking_number"), returnTrackingUrl: text("return_tracking_url"), buyerShippedAt: timestamp("buyer_shipped_at", { withTimezone: true }), lastError: text("last_error"), version: integer("version").notNull().default(0), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`) }, (table) => [index("idx_return_requests_order").on(table.orderId), index("idx_return_requests_status").on(table.status), uniqueIndex("idx_return_requests_idempotency").on(table.idempotencyKey)]);

export const returnItems = pgTable("return_items", { id: text("id").primaryKey().notNull(), returnRequestId: text("return_request_id").notNull(), orderItemId: text("order_item_id").notNull(), productId: text("product_id"), quantityRequested: integer("quantity_requested").notNull(), quantityApproved: integer("quantity_approved"), quantityReceived: integer("quantity_received"), quantityCompleted: integer("quantity_completed"), condition: text("condition"), stockDisposition: text("stock_disposition"), inspectionNote: text("inspection_note"), inspectionResult: jsonb("inspection_result"), completedAt: timestamp("completed_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`) }, (table) => [index("idx_return_items_request").on(table.returnRequestId), index("idx_return_items_order_item").on(table.orderItemId), index("idx_return_items_product").on(table.productId)]);

export const returnEvents = pgTable("return_events", { id: text("id").primaryKey().notNull(), returnRequestId: text("return_request_id").notNull(), orderId: text("order_id"), eventType: text("event_type").notNull(), previousStatus: text("previous_status"), newStatus: text("new_status"), payloadSnapshot: jsonb("payload_snapshot"), errorCode: text("error_code"), errorMessage: text("error_message"), idempotencyKey: text("idempotency_key"), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`) }, (table) => [index("idx_return_events_request").on(table.returnRequestId, table.createdAt), uniqueIndex("idx_return_events_idempotency").on(table.idempotencyKey)]);

export const refunds = pgTable("refunds", { id: text("id").primaryKey().notNull(), orderId: text("order_id").notNull(), returnRequestId: text("return_request_id"), channel: text("channel"), externalRefundId: text("external_refund_id"), type: text("type").notNull(), status: text("status").notNull(), currency: text("currency").notNull().default("EUR"), subtotalAmount: numeric("subtotal_amount", { precision: 18, scale: 6 }).notNull(), shippingAmount: numeric("shipping_amount", { precision: 18, scale: 6 }).notNull().default("0"), taxAmount: numeric("tax_amount", { precision: 18, scale: 6 }).notNull().default("0"), marketplaceFeeAdjustment: numeric("marketplace_fee_adjustment", { precision: 18, scale: 6 }), paymentFeeAdjustment: numeric("payment_fee_adjustment", { precision: 18, scale: 6 }), totalAmount: numeric("total_amount", { precision: 18, scale: 6 }).notNull(), reason: text("reason"), idempotencyKey: text("idempotency_key").notNull(), submittedAt: timestamp("submitted_at", { withTimezone: true }), succeededAt: timestamp("succeeded_at", { withTimezone: true }), failedAt: timestamp("failed_at", { withTimezone: true }), lastError: text("last_error"), version: integer("version").notNull().default(0), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`) }, (table) => [index("idx_refunds_order").on(table.orderId), index("idx_refunds_return").on(table.returnRequestId), index("idx_refunds_status").on(table.status), uniqueIndex("idx_refunds_idempotency").on(table.idempotencyKey)]);

export const refundAllocations = pgTable("refund_allocations", { id: text("id").primaryKey().notNull(), refundId: text("refund_id").notNull(), orderItemId: text("order_item_id"), returnItemId: text("return_item_id"), quantity: integer("quantity"), amount: numeric("amount", { precision: 18, scale: 6 }).notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`) }, (table) => [index("idx_refund_allocations_refund").on(table.refundId)]);

export const refundEvents = pgTable("refund_events", { id: text("id").primaryKey().notNull(), refundId: text("refund_id").notNull(), orderId: text("order_id"), eventType: text("event_type").notNull(), previousStatus: text("previous_status"), newStatus: text("new_status"), payloadSnapshot: jsonb("payload_snapshot"), actor: text("actor"), source: text("source"), idempotencyKey: text("idempotency_key"), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`) }, (table) => [index("idx_refund_events_refund").on(table.refundId, table.createdAt), uniqueIndex("idx_refund_events_idempotency").on(table.idempotencyKey)]);

export const saleReversals = pgTable("sale_reversals", {
  id: integer("id").primaryKey().notNull().default(sql`now()`),
});

export const refundAttempts = pgTable("refund_attempts", { id: text("id").primaryKey().notNull(), refundId: text("refund_id").notNull(), attemptNumber: integer("attempt_number").notNull(), channel: text("channel"), status: text("status").notNull(), externalRefundId: text("external_refund_id"), requestSnapshot: jsonb("request_snapshot").notNull(), responseSnapshot: jsonb("response_snapshot"), errorCode: text("error_code"), errorMessage: text("error_message"), orderId: text("order_id"), idempotencyKey: text("idempotency_key"), createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`) }, (table) => [index("idx_refund_attempts_refund").on(table.refundId), index("idx_refund_attempts_status").on(table.status)]);

export const erpIntegrationClients = pgTable("erp_integration_clients", {
  id: integer("id").primaryKey().notNull().default(sql`now()`),
});

export const erpIntegrationAudit = pgTable("erp_integration_audit", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const erpSyncCheckpoints = pgTable("erp_sync_checkpoints", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const erpCommandExecutions = pgTable("erp_command_executions", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const productErpMetadata = pgTable("product_erp_metadata", {
  productId: numeric("product_id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});

export const suppliers = pgTable("suppliers", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const purchases = pgTable("purchases", {
  id: numeric("id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});

export const purchaseLines = pgTable("purchase_lines", {
  id: numeric("id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});

export const purchaseAllocations = pgTable("purchase_allocations", {
  id: numeric("id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});

export const purchaseReceipts = pgTable("purchase_receipts", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const purchaseReceiptLines = pgTable("purchase_receipt_lines", {
  id: integer("id").primaryKey().notNull().default(sql`now()`),
});

export const purchaseEvents = pgTable("purchase_events", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const customers = pgTable("customers", {
  id: text("id").primaryKey().notNull(),
  email: text("email"),
  displayName: text("display_name"),
  phone: text("phone"),
  erpReferenceId: text("erp_reference_id").unique(),
  safeMetadata: jsonb("safe_metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const customerProfiles = pgTable("customer_profiles", {
  id: text("id").primaryKey().notNull(),
  erpReferenceId: text("erp_reference_id"),
  marketplaceBuyerId: text("marketplace_buyer_id"),
  email: text("email"),
  phone: text("phone"),
  vatNumber: text("vat_number"),
  name: text("name"),
  status: text("status").notNull().default("Active"),
  source: text("source").notNull().default("ERP"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("idx_customer_profiles_email").on(table.email)]);
export const customerAddresses = pgTable("customer_addresses", {
  id: text("id").primaryKey().notNull(),
  customerId: text("customer_id"),
  type: text("type"),
  name: text("name"),
  line1: text("line1"),
  line2: text("line2"),
  city: text("city"),
  region: text("region"),
  postalCode: text("postal_code"),
  country: text("country"),
  countryCode: text("country_code"),
  fingerprint: text("fingerprint"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

// Packet J identity tables are separate from the canonical business Customer.
export const customerAccounts = pgTable("customer_accounts", {
  id: text("id").primaryKey().notNull(),
  customerId: text("customer_id").notNull().unique(),
  normalizedEmail: text("normalized_email").notNull().unique(),
  passwordHash: text("password_hash"),
  emailVerifiedAt: text("email_verified_at"),
  status: text("status").notNull().default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const customerSessions = pgTable("customer_sessions", {
  id: text("id").primaryKey().notNull(),
  accountId: text("account_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  revokedAt: text("revoked_at"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("idx_customer_sessions_account").on(table.accountId), index("idx_customer_sessions_expiry").on(table.expiresAt)]);
export const customerSecurityTokens = pgTable("customer_security_tokens", {
  id: text("id").primaryKey().notNull(),
  accountId: text("account_id").notNull(),
  purpose: text("purpose").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  consumedAt: text("consumed_at"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("idx_customer_security_tokens_account").on(table.accountId, table.purpose), index("idx_customer_security_tokens_expiry").on(table.expiresAt)]);
export const customerAuthProviders = pgTable("customer_auth_providers", {
  id: text("id").primaryKey().notNull(),
  accountId: text("account_id").notNull(),
  provider: text("provider").notNull(),
  subject: text("subject").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("idx_customer_auth_providers_subject").on(table.provider, table.subject), uniqueIndex("idx_customer_auth_providers_account").on(table.accountId, table.provider)]);
export const customerOAuthAttempts = pgTable("customer_oauth_attempts", {
  id: text("id").primaryKey().notNull(),
  stateHash: text("state_hash").notNull().unique(),
  nonce: text("nonce").notNull(),
  codeVerifier: text("code_verifier").notNull(),
  expiresAt: text("expires_at").notNull(),
  consumedAt: text("consumed_at"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("idx_customer_oauth_attempts_expiry").on(table.expiresAt)]);

export const customerConsents = pgTable("customer_consents", {
  id: text("id").primaryKey().notNull(),
});

export const customerEvents = pgTable("customer_events", {
  id: text("id").primaryKey().notNull(),
});

export const erpCustomerLinks = pgTable("erp_customer_links", {
  id: text("id").primaryKey().notNull(),
  customerId: text("customer_id").notNull(),
  erpReferenceId: text("erp_reference_id").notNull().unique(),
  status: text("status").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const invoices = pgTable("invoices", {
  id: numeric("id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});

export const invoiceLines = pgTable("invoice_lines", {
  id: numeric("id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});

export const invoiceEvents = pgTable("invoice_events", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const financeEntries = pgTable("finance_entries", {
  id: numeric("id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});

// Sprint 134: stub only, matching this file's existing convention for every table introduced
// after the Sprint 24 postgres foundation (see invoices/financeEntries above) - SQLite remains
// the current authoritative deployment; this file's post-foundation tables are declared, not
// functionally maintained, until a real Postgres migration effort resumes.
export const shippingMethods = pgTable("shipping_methods", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const warehouses = pgTable("warehouses", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const warehouseLocations = pgTable("warehouse_locations", {
  id: integer("id").primaryKey().notNull().default(sql`now()`),
});

export const stockReservations = pgTable("stock_reservations", {
  id: integer("id").primaryKey().notNull().default(sql`now()`),
});

export const pickingTasks = pgTable("picking_tasks", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

export const pickingTaskLines = pgTable("picking_task_lines", {
  id: integer("id").primaryKey().notNull().default(sql`now()`),
});

export const packingTasks = pgTable("packing_tasks", {
  id: numeric("id", { precision: 18, scale: 6 }).primaryKey().notNull().default(sql`now()`),
});

export const packingTaskLines = pgTable("packing_task_lines", {
  id: integer("id").primaryKey().notNull().default(sql`now()`),
});

export const warehouseEvents = pgTable("warehouse_events", {
  id: text("id").primaryKey().notNull().default(sql`now()`),
});

/** Sprint 64B: admin authentication foundation. */
export const adminUsers = pgTable("admin_users", {
  id: text("id").primaryKey().notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull(),
  status: text("status").notNull().default("active"),
  sessionVersion: integer("session_version").notNull().default(1),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const adminSessions = pgTable("admin_sessions", {
  id: text("id").primaryKey().notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  adminUserId: text("admin_user_id").notNull(),
  sessionVersion: integer("session_version").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().default(sql`now()`),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [index("idx_admin_sessions_admin_user").on(table.adminUserId)]);

export const adminAuthEvents = pgTable("admin_auth_events", {
  id: text("id").primaryKey().notNull(),
  adminUserId: text("admin_user_id"),
  email: text("email").notNull(),
  eventType: text("event_type").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_admin_auth_events_email_created").on(table.email, table.createdAt), index("idx_admin_auth_events_admin_user").on(table.adminUserId)]);

/**
 * Sprint 107: mirrors schema.sqlite.ts's marketplacePreparations exactly -
 * see that file for the full rationale (in-flight, unapproved AI
 * marketplace-preparation proposal, one row per (productId, channel), never
 * the destination of approved content itself).
 */
export const marketplacePreparations = pgTable("marketplace_preparations", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  channel: text("channel").notNull(),
  status: text("status").notNull().default("pending"),
  baseProductUpdatedAt: timestamp("base_product_updated_at", { withTimezone: true }).notNull(),
  suggestedTitle: text("suggested_title"),
  suggestedDescription: text("suggested_description"),
  suggestedConditionDescription: text("suggested_condition_description"),
  suggestedItemSpecifics: text("suggested_item_specifics"),
  suggestedTags: text("suggested_tags"),
  suggestedMaterials: text("suggested_materials"),
  suggestedStyle: text("suggested_style"),
  suggestedOccasion: text("suggested_occasion"),
  suggestedShortDescription: text("suggested_short_description"),
  suggestedSeoTitle: text("suggested_seo_title"),
  suggestedMetaDescription: text("suggested_meta_description"),
  suggestedFocusKeyword: text("suggested_focus_keyword"),
  providerName: text("provider_name").notNull(),
  promptVersion: text("prompt_version").notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  appliedByAdminUserId: text("applied_by_admin_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_marketplace_preparations_product_channel").on(table.productId, table.channel)]);

/**
 * Sprint 148: mirrors schema.sqlite.ts's canonicalProductAiProposals exactly - the isolated,
 * non-channel-scoped canonical Product AI proposal, one row per product_id. See that file for
 * the full rationale.
 */
export const canonicalProductAiProposals = pgTable("canonical_product_ai_proposals", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  status: text("status").notNull().default("pending"),
  baseProductUpdatedAt: timestamp("base_product_updated_at", { withTimezone: true }).notNull(),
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
  suggestedLengthValue: numeric("suggested_length_value", { precision: 18, scale: 6 }),
  suggestedWidthValue: numeric("suggested_width_value", { precision: 18, scale: 6 }),
  suggestedHeightValue: numeric("suggested_height_value", { precision: 18, scale: 6 }),
  suggestedDimensionUnit: text("suggested_dimension_unit"),
  suggestedWeightValue: numeric("suggested_weight_value", { precision: 18, scale: 6 }),
  suggestedWeightUnit: text("suggested_weight_unit"),
  suggestedMarketingTags: text("suggested_marketing_tags"),
  providerName: text("provider_name").notNull(),
  promptVersion: text("prompt_version").notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  appliedByAdminUserId: text("applied_by_admin_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_canonical_product_ai_proposals_product").on(table.productId)]);

/**
 * Sprint 140: the normalized Product Marketing Tag taxonomy - a distinct concept from Product
 * Category, Collections, SEO keywords, and Etsy listing tags. `key` is the canonicalized machine
 * key (see services/marketingTags.ts's canonicalizeMarketingTagKey - deliberately NOT the shared
 * validation/common.ts slugify()); `label` is the admin-facing friendly text. No FK constraint on
 * product_marketing_tags, matching this schema's established convention.
 */
export const marketingTags = pgTable("marketing_tags", {
  id: text("id").primaryKey().notNull(),
  key: text("key").notNull(),
  label: text("label").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_marketing_tags_key_unique").on(table.key)]);
export const productMarketingTags = pgTable("product_marketing_tags", {
  id: text("id").primaryKey().notNull(),
  productId: text("product_id").notNull(),
  marketingTagId: text("marketing_tag_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_product_marketing_tags_unique").on(table.productId, table.marketingTagId)]);

export const socialContents = pgTable("social_contents", {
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
  aiGeneratedAt: timestamp("ai_generated_at", { withTimezone: true }),
  aiRequestId: text("ai_request_id"),
  aiSourceProductId: text("ai_source_product_id"),
  productId: text("product_id").references(() => products.id, { onDelete: "set null" }),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_social_contents_queue").on(table.status, table.contentType, table.updatedAt), uniqueIndex("idx_social_contents_ai_request_unique").on(table.aiRequestId)]);

export const socialContentMedia = pgTable("social_content_media", {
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
export const socialPreparedImages = pgTable("social_prepared_images", {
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
export const socialContentApprovals = pgTable("social_content_approvals", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  contentId: text("content_id").notNull().references(() => socialContents.id, { onDelete: "restrict" }),
  preparedImageId: text("prepared_image_id").notNull().references(() => socialPreparedImages.id, { onDelete: "restrict" }),
  contentVersion: integer("content_version").notNull(),
  approvedByAdminUserId: text("approved_by_admin_user_id").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [
  uniqueIndex("idx_social_content_approvals_request_unique").on(table.requestId),
]);

/** Immutable publishing intent, independent of provider execution. */
export const socialPublishIntents = pgTable("social_publish_intents", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  approvalId: text("approval_id").notNull().references(() => socialContentApprovals.id, { onDelete: "restrict" }),
  requestedByAdminUserId: text("requested_by_admin_user_id").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [
  uniqueIndex("idx_social_publish_intents_request_unique").on(table.requestId),
  uniqueIndex("idx_social_publish_intents_approval_unique").on(table.approvalId),
]);

/** Canonical requested time only; no execution state. */
export const socialPublishSchedules = pgTable("social_publish_schedules", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  publishIntentId: text("publish_intent_id").notNull().references(() => socialPublishIntents.id, { onDelete: "restrict" }),
  requestedPublicationAt: timestamp("requested_publication_at", { withTimezone: true }).notNull(),
  requestedByAdminUserId: text("requested_by_admin_user_id").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [
  uniqueIndex("idx_social_publish_schedules_request_unique").on(table.requestId),
  uniqueIndex("idx_social_publish_schedules_intent_unique").on(table.publishIntentId),
]);

/** Durable handoff identity only; nullable execution references are reserved for later attachment. */
export const socialPublishScheduleExecutions = pgTable("social_publish_schedule_executions", {
  id: text("id").primaryKey().notNull(),
  scheduleId: text("schedule_id").notNull().references(() => socialPublishSchedules.id, { onDelete: "restrict" }),
  backgroundJobId: text("background_job_id").references(() => backgroundJobs.id, { onDelete: "restrict" }),
  instagramAttemptId: text("instagram_attempt_id").references(() => instagramPublishAttempts.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [
  uniqueIndex("idx_social_schedule_executions_schedule_unique").on(table.scheduleId),
  uniqueIndex("idx_social_schedule_executions_job_unique").on(table.backgroundJobId),
  uniqueIndex("idx_social_schedule_executions_attempt_unique").on(table.instagramAttemptId),
]);

/** PHASE-2A: invoice intake foundation (migration 0046) - see schema.sqlite.ts. Money is numeric(18,6). */
export const invoiceCostSets = pgTable("invoice_cost_sets", {
  id: text("id").primaryKey().notNull(), status: text("status").notNull().default("open"), title: text("title").notNull(), purchaseId: text("purchase_id"), approvedBy: text("approved_by"), approvedAt: timestamp("approved_at", { withTimezone: true }), notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_invoice_cost_sets_status").on(table.status, table.createdAt)]);
export const invoiceIntakes = pgTable("invoice_intakes", {
  id: text("id").primaryKey().notNull(), costSetId: text("cost_set_id").notNull(), invoiceType: text("invoice_type").notNull(), status: text("status").notNull().default("uploaded"),
  fileRelativePath: text("file_relative_path").notNull(), fileSha256: text("file_sha256").notNull(), fileSizeBytes: integer("file_size_bytes").notNull(), fileMime: text("file_mime").notNull(), originalFilenameSanitized: text("original_filename_sanitized"),
  supplierName: text("supplier_name"), supplierVatNumber: text("supplier_vat_number"), platform: text("platform"), invoiceNumber: text("invoice_number"), issueDate: text("issue_date"), paidDate: text("paid_date"),
  currency: text("currency"), totalOriginal: numeric("total_original", { precision: 18, scale: 6 }), vatNote: text("vat_note"), reverseCharge: boolean("reverse_charge"), lotNumbers: text("lot_numbers"), extractionJson: text("extraction_json"), editsJson: text("edits_json"),
  fxRate: numeric("fx_rate", { precision: 18, scale: 6 }), fxRateDate: text("fx_rate_date"), fxSource: text("fx_source"), bankDebitEur: numeric("bank_debit_eur", { precision: 18, scale: 6 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_invoice_intakes_set_sha256").on(table.costSetId, table.fileSha256), index("idx_invoice_intakes_set").on(table.costSetId, table.createdAt)]);
export const invoiceCostSetItems = pgTable("invoice_cost_set_items", {
  id: text("id").primaryKey().notNull(), costSetId: text("cost_set_id").notNull(), productId: text("product_id").notNull(), valueWeightEur: numeric("value_weight_eur", { precision: 18, scale: 6 }), weightSource: text("weight_source"),
  allocLotEur: numeric("alloc_lot_eur", { precision: 18, scale: 6 }), allocHammerFeeEur: numeric("alloc_hammer_fee_eur", { precision: 18, scale: 6 }), allocPremiumEur: numeric("alloc_premium_eur", { precision: 18, scale: 6 }), allocTransportEur: numeric("alloc_transport_eur", { precision: 18, scale: 6 }), allocForwarderEur: numeric("alloc_forwarder_eur", { precision: 18, scale: 6 }), allocFxDiffEur: numeric("alloc_fx_diff_eur", { precision: 18, scale: 6 }), allocTotalEur: numeric("alloc_total_eur", { precision: 18, scale: 6 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [uniqueIndex("idx_invoice_cost_set_items_set_product").on(table.costSetId, table.productId)]);

export const ebayStatementImports = pgTable("ebay_statement_imports", {
  id: text("id").primaryKey().notNull(), fileSha256: text("file_sha256").notNull(), seller: text("seller"), periodStart: text("period_start"), periodEnd: text("period_end"),
  insertedCount: integer("inserted_count").notNull(), updatedCount: integer("updated_count").notNull(), unchangedCount: integer("unchanged_count").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
});
export const ebayStatementRows = pgTable("ebay_statement_rows", {
  id: text("id").primaryKey().notNull(), rowType: text("row_type").notNull(), transactionDate: text("transaction_date").notNull(),
  orderNumber: text("order_number"), transactionId: text("transaction_id"), referenceId: text("reference_id"), itemId: text("item_id"), title: text("title"), customLabel: text("custom_label"), shipCountry: text("ship_country"), shipCity: text("ship_city"), quantity: integer("quantity"),
  itemSubtotalUsd: numeric("item_subtotal_usd", { precision: 18, scale: 6 }).notNull().default("0"), shippingUsd: numeric("shipping_usd", { precision: 18, scale: 6 }).notNull().default("0"), ebayTaxUsd: numeric("ebay_tax_usd", { precision: 18, scale: 6 }).notNull().default("0"), feesUsd: numeric("fees_usd", { precision: 18, scale: 6 }).notNull().default("0"), grossUsd: numeric("gross_usd", { precision: 18, scale: 6 }).notNull().default("0"), netEur: numeric("net_eur", { precision: 18, scale: 6 }).notNull().default("0"),
  exchangeRate: numeric("exchange_rate", { precision: 18, scale: 6 }), fundsStatus: text("funds_status"), payoutId: text("payout_id"), payoutDate: text("payout_date"), description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_ebay_statement_rows_date").on(table.transactionDate, table.rowType), index("idx_ebay_statement_rows_order").on(table.orderNumber)]);

export const marketplaceReportSales = pgTable("marketplace_report_sales", {
  id: text("id").primaryKey().notNull(), channel: text("channel").notNull(), sourceRowId: text("source_row_id").notNull(), saleDate: text("sale_date").notNull(), decision: text("decision").notNull(), currency: text("currency").notNull(),
  orderNumber: text("order_number"), title: text("title"), customLabel: text("custom_label"), listingId: text("listing_id"), productId: text("product_id"), matchMethod: text("match_method"), internalOrderId: text("internal_order_id"), marketplaceOrderId: text("marketplace_order_id"), shipCountry: text("ship_country"), shipCity: text("ship_city"),
  itemSubtotal: numeric("item_subtotal", { precision: 18, scale: 6 }), shipping: numeric("shipping", { precision: 18, scale: 6 }), fxRate: numeric("fx_rate", { precision: 18, scale: 6 }), subtotalEur: numeric("subtotal_eur", { precision: 18, scale: 6 }), shippingEur: numeric("shipping_eur", { precision: 18, scale: 6 }), marketplaceFeeEur: numeric("marketplace_fee_eur", { precision: 18, scale: 6 }), adFeeEur: numeric("ad_fee_eur", { precision: 18, scale: 6 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
}, (table) => [index("idx_marketplace_report_sales_channel_date").on(table.channel, table.saleDate), index("idx_marketplace_report_sales_order").on(table.internalOrderId)]);
