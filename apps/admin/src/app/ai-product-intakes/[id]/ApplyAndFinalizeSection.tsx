"use client";

import {
  AiProductIntakeStatus,
  PRODUCT_CONDITION_VALUES,
  ProductType,
  type AiIntakePhoto,
  type AiIntakeProposalReview,
  type ProductCondition,
  type AiProductIntake,
} from "@noctella/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { aiProductIntakesApi } from "@/lib/aiProductIntakes";
interface StockCategoryOption { id: string; name: string; path: string; skuPrefix: string | null; stockAcceptanceAllowed: boolean }

interface Props {
  intakeId: string;
  intake: AiProductIntake;
  photos: AiIntakePhoto[];
  /** Chosen in the photo section; becomes the product's primary photo. */
  mainPhotoId?: string | null;
  proposal: AiIntakeProposalReview | null;
  onIntakeChanged: () => Promise<AiProductIntake>;
  onPhotosReload: () => Promise<AiIntakePhoto[]>;
}

/** Empty-string form fields are sent as undefined, never as "" - mirrors the validation schema's optional().trim().min(1) contract. */
function toOptionalField(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

/**
 * Sprint 137: warehouse-facing Stock Acceptance. Price is deliberately absent from this form
 * entirely - the warehouse must never enter, and this component never sends, a sales price (see
 * Product.priceEur's own nullable doc comment in @noctella/shared and
 * validation/aiIntakeStockAcceptance.ts's now-optional priceEur). Category and Type remain the
 * only required fields; Quantity/Brand/Model/Condition are shown as useful physical/factual
 * fields; every Admin/marketplace-preparation field (manufacturer, country of origin, period,
 * materials, condition description, SEO title, meta description) is tucked behind one collapsed
 * "More details (optional)" disclosure so the warehouse operator's primary path stays short.
 *
 * Sprint 97/106 (unchanged): Stock Acceptance (canonical Product/Inventory write, SKU is
 * system-generated - never entered here) and Finalize (canonical ProductPhoto write) remain two
 * separate backend transactions - Sprint 137 does not merge them. What changes is orchestration:
 * a successful Stock Acceptance now automatically chains a Finalize call (using the existing
 * default-to-first-staged-photo behavior, since this simplified flow has no primary-photo
 * picker) before navigating to the Stock Receipt/label route - the operator no longer sees a
 * separate manual "Finalize Photos" step on the happy path. If Finalize fails after Stock
 * Acceptance already succeeded, this never re-runs Stock Acceptance (no duplicate Product/SKU),
 * never fabricates a failure of the already-successful accept, and exposes a minimal
 * "Retry photo finalization" recovery action instead.
 */
export function ApplyAndFinalizeSection({ intakeId, intake, photos, mainPhotoId, proposal, onIntakeChanged, onPhotosReload }: Props) {
  const router = useRouter();
  const [categories, setCategories] = useState<StockCategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [type, setType] = useState<string>(ProductType.UniqueItem);
  const [stockQuantity, setStockQuantity] = useState("");
  const [purchaseCost, setPurchaseCost] = useState("");
  const [purchaseSource, setPurchaseSource] = useState("");
  const [auctionHouse, setAuctionHouse] = useState("");
  const [invoiceReferenceNumber, setInvoiceReferenceNumber] = useState("");
  const [provenance, setProvenance] = useState("");
  const [previousOwner, setPreviousOwner] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [condition, setCondition] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [countryOfOrigin, setCountryOfOrigin] = useState("");
  const [period, setPeriod] = useState("");
  const [materials, setMaterials] = useState("");
  const [conditionDescription, setConditionDescription] = useState("");
  const [seoTitle, setSeoTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [confirmAccept, setConfirmAccept] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [finalizing, setFinalizing] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  /** Sprint 137: the productId returned by a successful Stock Acceptance in THIS session - used
   * to navigate to the label route without waiting for an intake reload round-trip. */
  const [acceptedProductId, setAcceptedProductId] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ items: StockCategoryOption[] }>("/api/categories/stock-acceptance-options")
      .then((res) => setCategories(res.items))
      .catch(() => setError("Unable to load Stock Acceptance categories. Reload before accepting."));
  }, []);

  // Warehouse facts are explicit declarations: a saved change replaces the form values.
  useEffect(() => {
    if (intake.declaredCondition) setCondition(intake.declaredCondition);
    if (intake.testNote) setConditionDescription(intake.testNote);
  }, [intake.declaredCondition, intake.testNote]);

  // Pre-fills from the AI's suggestions only while the admin has not yet
  // entered a value of their own (prev is empty) - never overwrites an
  // in-progress edit if the proposal reference changes again later.
  useEffect(() => {
    if (!proposal) return;
    setBrand((prev) => prev || proposal.suggestedBrand || "");
    setModel((prev) => prev || proposal.suggestedModel || "");
    setManufacturer((prev) => prev || proposal.suggestedManufacturer || "");
    setCountryOfOrigin((prev) => prev || proposal.suggestedCountryOfOrigin || "");
    setPeriod((prev) => prev || proposal.suggestedPeriod || "");
    setMaterials((prev) => prev || proposal.suggestedMaterials || "");
    setConditionDescription((prev) => prev || proposal.suggestedConditionDescription || "");
    setSeoTitle((prev) => prev || proposal.suggestedSeoTitle || "");
    setMetaDescription((prev) => prev || proposal.suggestedMetaDescription || "");
  }, [proposal]);

  // The AI category is preselected only once options are loaded and only if it is selectable here
  // (an eligible leaf when category SKUs are enabled). An operator choice, including clearing it,
  // is never overwritten. Invalid or legacy suggestions are reported, not silently applied.
  const suggestedCategoryId = proposal?.suggestedCategoryId ?? null;
  const suggestedOption = suggestedCategoryId ? categories.find((c) => c.id === suggestedCategoryId) : undefined;
  const suggestionAllowed = suggestedOption?.stockAcceptanceAllowed === true;
  useEffect(() => {
    if (categoryTouched || !suggestionAllowed || !suggestedCategoryId) return;
    setCategoryId((prev) => prev || suggestedCategoryId);
  }, [categoryTouched, suggestionAllowed, suggestedCategoryId]);
  const categoryWarning =
    suggestedCategoryId && categories.length > 0 && !suggestionAllowed &&
    !categories.some((c) => c.id === categoryId && c.stockAcceptanceAllowed)
      ? `The AI-suggested category${suggestedOption ? ` "${suggestedOption.path}"` : ""} cannot be used for Stock Acceptance. Select a subcategory manually.`
      : null;

  /** Sprint 137: reuses the existing finalize-photos contract. The owner's chosen main
   * photo is sent as primaryIntakePhotoId; without one the backend uses the first staged photo. */
  async function runFinalize(productId: string) {
    setFinalizing(true);
    setFinalizeError(null);
    try {
      await (mainPhotoId ? aiProductIntakesApi.finalizePhotos(intakeId, mainPhotoId) : aiProductIntakesApi.finalizePhotos(intakeId));
      await onPhotosReload();
      await onIntakeChanged();
      router.push(`/products/${productId}/label`);
    } catch (err) {
      setFinalizeError(err instanceof ApiError ? err.message : "Failed to finalize photos");
    } finally {
      setFinalizing(false);
    }
  }

  async function handleAcceptIntoStock() {
    if (!proposal) return;
    setError(null);
    if (!categories.some(category => category.id === categoryId && category.stockAcceptanceAllowed)) {
      setError("Select a valid Stock Acceptance category.");
      return;
    }
    const cost = purchaseCost.trim() === "" ? undefined : Number(purchaseCost);
    if (cost !== undefined && (!Number.isFinite(cost) || cost < 0)) {
      setError("Purchase cost must be a non-negative number.");
      return;
    }
    setAccepting(true);
    try {
      const product = await aiProductIntakesApi.acceptIntoStock(intakeId, {
        categoryId,
        type,
        stockQuantity: stockQuantity ? Number(stockQuantity) : undefined,
        purchaseCost: cost,
        purchaseSource: toOptionalField(purchaseSource),
        auctionHouse: toOptionalField(auctionHouse),
        invoiceReferenceNumber: toOptionalField(invoiceReferenceNumber),
        provenance: toOptionalField(provenance),
        previousOwner: toOptionalField(previousOwner),
        brand: toOptionalField(brand),
        model: toOptionalField(model),
        condition: condition as ProductCondition,
        manufacturer: toOptionalField(manufacturer),
        countryOfOrigin: toOptionalField(countryOfOrigin),
        period: toOptionalField(period),
        materials: toOptionalField(materials),
        conditionDescription: toOptionalField(conditionDescription),
        seoTitle: toOptionalField(seoTitle),
        metaDescription: toOptionalField(metaDescription),
        expectedProposalUpdatedAt: proposal.updatedAt,
      });
      setConfirmAccept(false);
      setAcceptedProductId(product.id);
      await onIntakeChanged();
      await runFinalize(product.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to accept into stock");
    } finally {
      setAccepting(false);
    }
  }

  // Sprint 137: also hidden once this session has already accepted (acceptedProductId set) even if
  // the intake prop's status hasn't caught up to "Applied" yet - see needsFinalizeRetry below for
  // why that prop can lag behind local state immediately after a successful accept.
  const canAccept = intake.status === AiProductIntakeStatus.Open && acceptedProductId === null;
  // Sprint 137: Applied means Stock Acceptance already succeeded but Finalize has not completed -
  // either the automatic chain above is still running (finalizing) or a prior attempt failed
  // (finalizeError) or this page was reloaded after leaving that state. Never re-runs Stock
  // Acceptance from here - only the Finalize step is retryable. Checks acceptedProductId (this
  // session's own just-succeeded accept) in addition to the intake prop's own status, since the
  // parent only re-fetches/re-renders with the fresh intake after `onIntakeChanged()` resolves -
  // there is a real, brief window where Finalize has already failed locally but that prop update
  // has not landed yet; without this, the recovery UI could fail to appear at exactly the moment
  // it is needed.
  const needsFinalizeRetry = intake.status === AiProductIntakeStatus.Applied || acceptedProductId !== null;
  const retryProductId = acceptedProductId ?? intake.resultProductId ?? null;

  return (
    <div className="noctella-panel" style={{ padding: 20, marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Stock Acceptance</h3>
      {error && <p style={{ color: "#c86a6a" }}>{error}</p>}

      {canAccept && (
        <div style={{ marginBottom: 20 }}>
          {!proposal && <p style={{ fontSize: 12, color: "var(--noctella-aged-bronze)" }}>Generate and review a proposal first.</p>}
          <p style={{ fontSize: 12, color: "var(--noctella-aged-bronze)" }}>
            The Product SKU and barcode are generated automatically. No sales price is entered here - Admin assigns it later.
          </p>
          <div style={{ display: "grid", gap: 8, maxWidth: 360 }}>
            {categoryWarning && <p role="alert" style={{ fontSize: 12, color: "#c86a6a", margin: 0 }}>{categoryWarning}</p>}
            <select value={categoryId} onChange={(e) => { setCategoryTouched(true); setCategoryId(e.target.value); }} style={inputStyle}>
              <option value="">Select category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id} disabled={!c.stockAcceptanceAllowed}>
                  {c.path}{c.skuPrefix ? ` (${c.skuPrefix})` : ""}
                </option>
              ))}
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)} style={inputStyle}>
              {Object.values(ProductType).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              placeholder={type === ProductType.UniqueItem ? "Quantity (1 - Unique Item)" : "Quantity"}
              value={stockQuantity}
              onChange={(e) => setStockQuantity(e.target.value)}
              disabled={type === ProductType.UniqueItem}
              style={inputStyle}
            />
            <input placeholder="Brand (optional)" value={brand} onChange={(e) => setBrand(e.target.value)} style={inputStyle} />
            <input placeholder="Model (optional)" value={model} onChange={(e) => setModel(e.target.value)} style={inputStyle} />
            <label>Condition (required)
              <select value={condition} onChange={(e) => setCondition(e.target.value)} style={inputStyle}>
                <option value="">Select condition</option>
                {PRODUCT_CONDITION_VALUES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>

            <details>
              <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--noctella-aged-bronze)" }}>Acquisition (optional)</summary>
              <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                <label>Purchase cost (€)<input type="number" min="0" step="any" value={purchaseCost} onChange={(e) => setPurchaseCost(e.target.value)} style={inputStyle} /></label>
                <label>Purchase source<input placeholder="e.g. Kleinanzeigen, private seller, auction" value={purchaseSource} onChange={(e) => setPurchaseSource(e.target.value)} style={inputStyle} /></label>
                <label>Auction house<input value={auctionHouse} onChange={(e) => setAuctionHouse(e.target.value)} style={inputStyle} /></label>
                <label>Invoice / reference<input value={invoiceReferenceNumber} onChange={(e) => setInvoiceReferenceNumber(e.target.value)} style={inputStyle} /></label>
                <label>Provenance<input value={provenance} onChange={(e) => setProvenance(e.target.value)} style={inputStyle} /></label>
                <label>Previous owner<input value={previousOwner} onChange={(e) => setPreviousOwner(e.target.value)} style={inputStyle} /></label>
              </div>
            </details>

            <details>
              <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--noctella-aged-bronze)" }}>More details (optional)</summary>
              <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                <input
                  placeholder="Manufacturer (optional)"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  style={inputStyle}
                />
                <input
                  placeholder="Country of origin (optional)"
                  value={countryOfOrigin}
                  onChange={(e) => setCountryOfOrigin(e.target.value)}
                  style={inputStyle}
                />
                <input placeholder="Period (optional)" value={period} onChange={(e) => setPeriod(e.target.value)} style={inputStyle} />
                <input placeholder="Materials (optional)" value={materials} onChange={(e) => setMaterials(e.target.value)} style={inputStyle} />
                <input
                  placeholder="Condition description (optional)"
                  value={conditionDescription}
                  onChange={(e) => setConditionDescription(e.target.value)}
                  style={inputStyle}
                />
                <input placeholder="SEO title (optional)" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} style={inputStyle} />
                <input
                  placeholder="Meta description (optional)"
                  value={metaDescription}
                  onChange={(e) => setMetaDescription(e.target.value)}
                  style={inputStyle}
                />
              </div>
            </details>
          </div>
          {confirmAccept ? (
            <div style={{ marginTop: 8 }}>
              <p style={{ fontSize: 12 }}>Accept this item into stock?</p>
              {photos.length > 1 && (
                <p style={{ fontSize: 12, color: "var(--noctella-aged-bronze)" }}>
                  Main photo: photo {Math.max(1, photos.findIndex((photo) => photo.id === mainPhotoId) + 1)} of {photos.length} (change it in the photo section above).
                </p>
              )}
              <button
                onClick={handleAcceptIntoStock}
                disabled={accepting || finalizing || !proposal || !categories.some(c => c.id === categoryId && c.stockAcceptanceAllowed) || !condition}
                style={primaryButtonStyle}
              >
                {accepting ? "Accepting..." : finalizing ? "Finalizing photos..." : "Confirm Stock Acceptance"}
              </button>{" "}
              <button onClick={() => setConfirmAccept(false)} disabled={accepting || finalizing} style={secondaryButtonStyle}>
                Cancel
              </button>
            </div>
          ) : (
            <button onClick={() => setConfirmAccept(true)} disabled={!proposal} style={{ ...primaryButtonStyle, marginTop: 8 }}>
              Accept into Stock
            </button>
          )}
        </div>
      )}

      {needsFinalizeRetry && (
        <div>
          <h4>Finish Stock Acceptance</h4>
          <p style={{ fontSize: 12, color: "var(--noctella-aged-bronze)" }}>
            The Product was created, but canonical photos could not be finalized yet.
          </p>
          {finalizeError && <p style={{ color: "#c86a6a" }}>{finalizeError}</p>}
          {photos.length === 0 ? (
            <p style={{ fontSize: 12, color: "var(--noctella-aged-bronze)" }}>No staged photos to finalize.</p>
          ) : (
            <button
              onClick={() => retryProductId && runFinalize(retryProductId)}
              disabled={finalizing || !retryProductId}
              style={primaryButtonStyle}
            >
              {finalizing ? "Finalizing..." : "Retry photo finalization"}
            </button>
          )}
        </div>
      )}

      {intake.resultProductId && (
        <p style={{ marginTop: 16 }}>
          <Link href={`/products/${intake.resultProductId}`} style={{ color: "var(--noctella-ivory)" }}>
            View Product →
          </Link>
          {intake.status === AiProductIntakeStatus.Finalized && (
            <>
              {" · "}
              <Link href={`/products/${intake.resultProductId}/label`} style={{ color: "var(--noctella-ivory)" }}>
                View Stock Label →
              </Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  background: "var(--noctella-night-navy)",
  border: "1px solid var(--noctella-aged-bronze)",
  color: "var(--noctella-ivory)",
  borderRadius: 4,
  padding: "8px 10px",
  fontSize: 13,
};

const primaryButtonStyle: React.CSSProperties = {
  padding: "10px 18px",
  background: "var(--noctella-antique-gold)",
  color: "var(--noctella-night-navy)",
  border: "none",
  borderRadius: 4,
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
};

const secondaryButtonStyle: React.CSSProperties = {
  padding: "6px 10px",
  background: "transparent",
  color: "var(--noctella-ivory)",
  border: "1px solid var(--noctella-aged-bronze)",
  borderRadius: 4,
  cursor: "pointer",
};
