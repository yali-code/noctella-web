import { assertIntakeReadyForGenerationUseCase } from "../use-cases/ai-product-intake/useCases";
import { AiProductIntakeStatus, type AiIntakeProposalReview } from "@noctella/shared";
import type { DbClient } from "../db/client";
import { BadRequestError } from "./errors";
import { getIntakeById } from "./aiProductIntakes";
import { listIntakePhotos } from "./aiIntakePhotos";
import { createIntakeScopedPhotoStorageKeyResolver } from "./aiIntakePhotoStorageKeyResolver";
import { toProposalReview } from "./aiIntakeProposals";
import { listCategories } from "./categories";
import { categoryListQuerySchema } from "../validation/category";
import { listStockAcceptanceCategoryOptions } from "./stockAcceptanceCategories";
import { categorySkuEnabled } from "../repositories/product-write/categorySku";
import { LocalAiIntakePhotoPreviewReader } from "../ai-intake/photoReader";
import { createAiIntakeGenerationProvider } from "../ai-intake/providerFactory";
import type { AiIntakeAllowedCategory, AiIntakeGenerationProvider } from "../ai-intake/types";
import { createAiIntakeProposalRepository } from "../repositories/ai-intake-proposal/factory";
import { generateOrRegenerateProposalUseCase } from "../use-cases/ai-intake-proposal/useCases";

/**
 * Sprint 93 (mandatory correction): generation is now server-authoritative
 * and durable - a successful call persists exactly one current proposal per
 * intake and returns the persisted AiIntakeProposalReview representation
 * (the same shape GET /:id/proposal returns), never an ephemeral result.
 *
 * getIntakeById and listIntakePhotos remain the existing canonical Sprint
 * 90/91 services (no repository query is duplicated) - listIntakePhotos
 * performs its own existence check internally, so the explicit
 * getIntakeById call below is for the Open-status check specifically,
 * mirroring the same composition already used by
 * services/aiIntakePhotos.ts's own upload/list/delete functions.
 *
 * This service-layer Open-status pre-check is a fast-fail convenience only
 * - the actual persistence write independently re-verifies the intake is
 * still Open via an atomic guard inside the repository (see
 * repositories/ai-intake-proposal/drizzle.ts), so a cancellation racing
 * with generation cannot silently create or refresh a proposal.
 *
 * Regeneration (calling this again for an intake that already has a
 * proposal) is only allowed once every field decision is Pending -
 * enforced both as a fast pre-check and, independently, as part of the
 * atomic persistence write's guard - see use-cases/ai-intake-proposal/useCases.ts.
 *
 * Sprint 101: the provider default is now env-driven
 * (ai-intake/providerFactory.ts's createAiIntakeGenerationProvider, AI_INTAKE_PROVIDER=mock|openai,
 * defaulting to Mock) rather than a fixed module-level instance. It is a default-parameter
 * expression, not a top-level constant, so it is evaluated fresh on every call that omits the
 * `provider` argument - a misconfigured environment fails only that specific request, never
 * process startup - and existing test-only explicit-provider injection is unaffected.
 */
export async function generateIntakeProposal(
  db: DbClient,
  intakeId: string,
  provider: AiIntakeGenerationProvider = createAiIntakeGenerationProvider(),
): Promise<AiIntakeProposalReview> {
  const intake = await getIntakeById(db, intakeId); // throws NotFoundError if missing
  if (intake.status !== AiProductIntakeStatus.Open) {
    throw new BadRequestError(`Only an Open intake can generate a proposal (current status: "${intake.status}")`);
  }

  const photos = await listIntakePhotos(db, intakeId);
  // #390: providers only ever receive exposure-safe bytes (raw original-source uploads are never forwarded).
  const photoReader = new LocalAiIntakePhotoPreviewReader(createIntakeScopedPhotoStorageKeyResolver(db, intakeId));
  const driver = (process.env.DATABASE_DRIVER as string) || "sqlite";
  const repository = createAiIntakeProposalRepository(driver, db);

  // Sprint 106: reuses the existing canonical category list (services/categories.ts) unchanged -
  // never duplicated/hardcoded here - so the AI generation boundary can only ever suggest a
  // category that genuinely exists. Active categories only (includeInactive: false), matching what
  // an admin can actually select in the Product form.
  // With category SKU allocation enabled, Stock Acceptance only accepts eligible coded leaves, so
  // the AI may only choose from those (full paths, same canonical resolver as the selector and
  // allocator). Flag OFF keeps the original flat active-category list unchanged.
  const categories: AiIntakeAllowedCategory[] = categorySkuEnabled()
    ? (await listStockAcceptanceCategoryOptions(db, driver))
        .filter((option) => option.stockAcceptanceAllowed)
        .map((option) => ({ id: option.id, name: option.name, path: option.path }))
    : (await listCategories(db, categoryListQuerySchema.parse({ pageSize: 100, includeInactive: false }))).items
        .map((category) => ({ id: category.id, name: category.name }));

  const row = await generateOrRegenerateProposalUseCase(repository, provider, { intake, photos, categories }, photoReader);
  // The fingerprint just persisted was computed from the same photo read used to build the
  // generation context, so the freshly generated/regenerated proposal is never stale.
  return toProposalReview(row, false);
}

/** Admin entry point: requires the warehouse condition before any paid provider call. */
export async function generateIntakeProposalForAdmin(db: DbClient, intakeId: string): Promise<AiIntakeProposalReview> {
  assertIntakeReadyForGenerationUseCase(await getIntakeById(db, intakeId));
  return generateIntakeProposal(db, intakeId);
}
