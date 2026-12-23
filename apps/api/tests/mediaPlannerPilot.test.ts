// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createMediaPlanRepository } from "../src/repositories/media-planning/sqlite";
import { eligibleProducts } from "../src/use-cases/media-planning/planner";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./testDb";
import * as schema from "../src/db/schema.sqlite";
import { createAdminUser } from "../src/services/adminAuth";
import * as preparation from "../src/services/socialContentPreparation";
import * as publishing from "../src/services/instagramPublishing";
import * as jobs from "../src/services/backgroundJobs";
import { buildFfmpegArgs, partialReelPath, renderReel, type CommandRunner } from "../src/integrations/media/reelRenderer";
import { DeterministicMediaCopyProvider, OpenAiMediaCopyProvider, type MediaCopyProvider, type MediaCopyRequestItem } from "../src/integrations/media/mediaCopyProviders";
import {
  approveMediaPlan, deterministicRequestId, editMediaPlanItem, generateMediaPlan, getMediaPlannerReadiness, MediaPlanningBlockedError,
  getLatestMediaPlan, rejectMediaPlan, renderPlanReel, scheduleMediaPlan, type MediaPlannerDeps,
} from "../src/services/mediaPlanner";
import {
  FEED_DAY_INDEXES, localDateOf, planDates, recommendPostingHours, REEL_DAY_INDEXES, reslotDelayedItems, selectPlanProducts, slotFor, zonedTimeToUtc, type EligibleProduct,
} from "../src/use-cases/media-planning/planner";

/**
 * Media Planning Agent pilot: planner proposes -> owner approves -> Social Agent chain executes.
 * Never calls Instagram, OpenAI or a real ffmpeg; product rows are never mutated.
 * A plan is 14 days: 10 feed posts (days 1,2,3,5,6,8,9,10,12,13) + 4 Reels (days 4,7,11,14).
 */

const NOW = new Date("2030-10-05T12:00:00.000Z");
const TZ = "Europe/Sofia";
let db: ReturnType<typeof createTestDb>;
let actorId: string;
let assetDir: string;
const render = vi.fn();
const inspect = vi.fn();
const factory = preparation.createSocialContentPreparationService;

/** Fake ffmpeg: writes a minimal ISO-BMFF (ftyp) file at the output path (last argument). */
const fakeFfmpeg: CommandRunner = async (_cmd, args) => {
  const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(12)]);
  writeFileSync(args[args.length - 1]!, ftyp);
};
const deps = (overrides: Partial<MediaPlannerDeps> = {}): MediaPlannerDeps => ({
  driver: "test-memory", now: () => NOW, copyProvider: null, ffmpegAvailable: async () => true,
  render: (input, options) => renderReel(input, { ...options, run: fakeFfmpeg }),
  env: { ...process.env, MEDIA_ASSET_DIR: assetDir, MEDIA_PLANNER_TIMEZONE: TZ }, ...overrides,
});

function insertProduct(id: string, photos: number, extra: Partial<typeof schema.products.$inferInsert> = {}) {
  db.insert(schema.products).values({ id, sku: `SKU-${id}`, title: `Item ${id}`, slug: `item-${id}`, type: "unique_item", status: "published", stockQuantity: 1, updatedAt: "2030-01-01T00:00:00.000Z", ...extra }).run();
  for (let k = 0; k < photos; k += 1) {
    db.insert(schema.productPhotos).values({ id: `ph-${id.replace(/^p-/, "")}-${k}`, productId: id, processingStatus: "Ready", url: `/images/product-photos/${id}-${k}.webp`, thumbnailUrl: `/t-${id}-${k}.webp`, filename: `${id}-${k}.webp`, mimeType: "image/webp", sizeBytes: 10, width: 100, height: 100, isPrimary: k === 0, sortOrder: k }).run();
  }
}
/** p-1..p-`multiPhoto` are Reel-capable (5, 4, 3, then 2 Ready photos); the rest have one photo. */
function seedProducts(count: number, multiPhoto = 4) {
  const categories = ["Cameras", "Pens", "Watches"];
  categories.forEach((name, i) => db.insert(schema.categories).values({ id: `cat-${i}`, name, slug: name.toLowerCase() }).run());
  for (let n = 1; n <= count; n += 1) {
    insertProduct(`p-${n}`, n <= multiPhoto ? Math.max(2, 6 - n) : 1, { categoryId: `cat-${n % 3}`, brand: n === 1 ? "Olympus" : null, createdAt: `2030-0${(n % 9) + 1}-${String(Math.ceil(n / 9)).padStart(2, "0")}T00:00:00.000Z` });
  }
  // Ineligible noise: sold, out of stock, and a product without a Ready photo.
  db.insert(schema.products).values({ id: "sold", sku: "SOLD", title: "Sold", slug: "sold", type: "unique_item", status: "sold", stockQuantity: 0 }).run();
  db.insert(schema.products).values({ id: "nophoto", sku: "NOPHOTO", title: "No photo", slug: "nophoto", type: "unique_item", status: "published", stockQuantity: 1 }).run();
  db.insert(schema.productPhotos).values({ id: "ph-pending", productId: "nophoto", processingStatus: "Pending", url: "/images/product-photos/pending.webp", thumbnailUrl: "/x.webp", filename: "pending.webp", mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1 }).run();
}
const reelsOf = <T extends { contentType: string }>(items: readonly T[]) => items.filter((i) => i.contentType === "REEL");
const feedOf = <T extends { contentType: string }>(items: readonly T[]) => items.filter((i) => i.contentType === "FEED_POST");
/** The explicit owner Render Reel action (fake ffmpeg), one Reel at a time; `limit` renders only the first Reels. */
async function renderReels(planId: string, limit = Number.POSITIVE_INFINITY) {
  const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  try {
    for (const reel of reelsOf(getLatestMediaPlan(db)!.items).slice(0, limit)) await renderPlanReel(db, planId, reel.id, deps());
    return getLatestMediaPlan(db)!;
  } finally { spy.mockRestore(); }
}
const chainCounts = () => [schema.socialContents, schema.socialContentApprovals, schema.socialPublishIntents, schema.socialPublishSchedules].map((t) => db.select().from(t).all().length);
const productSnapshot = () => [db.select().from(schema.products).all(), db.select().from(schema.productPhotos).all()];
/** Owner-decision structure: 10 distinct feed products; each Reel reuses an earlier feed product with >= 2 photos; no product in two Reels. */
function expectPlanStructure(plan: NonNullable<ReturnType<typeof getLatestMediaPlan>>) {
  const feed = feedOf(plan.items), reels = reelsOf(plan.items);
  expect([feed.length, reels.length]).toEqual([10, 4]);
  expect(new Set(plan.items.map((i) => i.product.id)).size).toBe(10);
  expect(new Set(reels.map((r) => r.product.id)).size).toBe(4);
  for (const reel of reels) {
    const source = feed.find((f) => f.product.id === reel.product.id)!;
    expect(Date.parse(source.plannedAt)).toBeLessThan(Date.parse(reel.plannedAt));
    expect(reel.reusesFeedPost).toMatchObject({ itemId: source.id, planDay: source.planDay, sku: reel.product.sku });
    expect(reel.photos.length).toBeGreaterThanOrEqual(2);
  }
  expect(new Set(feed.map((i) => localDateOf(i.plannedAt, TZ))).size).toBe(10); // never two feed posts on one day
}

beforeEach(async () => {
  vi.stubEnv("DATABASE_DRIVER", "test-memory");
  vi.stubEnv("PUBLIC_API_ORIGIN", "https://api.example.test");
  db = createTestDb();
  assetDir = mkdtempSync(path.join(tmpdir(), "media-planner-"));
  vi.stubEnv("MEDIA_ASSET_DIR", assetDir);
  render.mockReset().mockImplementation(async () => ({ sourceFingerprint: "f".repeat(64), recipeVersion: "instagram-v1", outputPath: "/images/product-photos/prepared.jpg", url: "https://api.example.test/prepared.jpg" }));
  inspect.mockReset().mockResolvedValue(true);
  vi.spyOn(preparation, "createSocialContentPreparationService").mockImplementation((client) => factory(client, "test-memory", render, inspect));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected provider call"));
  vi.spyOn(publishing, "publishInstagramImage").mockRejectedValue(new Error("Planner must never publish"));
  vi.spyOn(jobs, "enqueueJob").mockRejectedValue(new Error("Planner must never enqueue"));
  await createAdminUser(db, { email: "owner@example.test", password: "safe-test-password-123", role: "owner" });
  actorId = db.select().from(schema.adminUsers).get()!.id;
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("Media Planning Agent - product selection (pure)", () => {
  const product = (id: string, category: string, photos: number, createdAt: string): EligibleProduct => ({
    id, sku: id.toUpperCase(), title: id, category, brand: null, condition: null, createdAt,
    photos: Array.from({ length: photos }, (_, k) => ({ id: `${id}-${k}`, url: `/x/${id}-${k}.webp`, isPrimary: k === 0, sortOrder: k })),
  });
  /** 4 categories x up to 4 products; newest first = lowest number. */
  const pool = (photosOf: (id: string) => number) => ["a1", "a2", "a3", "a4", "b1", "b2", "b3", "b4", "c1", "c2", "c3", "d1", "d2", "d3"]
    .map((id) => product(id, id[0]!.toUpperCase(), photosOf(id), `2030-01-${String(20 - Number(id[1])).padStart(2, "0")}T00:00:00Z`));
  const check = (selection: ReturnType<typeof selectPlanProducts>) => {
    if ("blocker" in selection) throw new Error(selection.blocker);
    expect(selection.feed).toHaveLength(10);
    expect(new Set(selection.feed.map((p) => p.id)).size).toBe(10);
    expect(selection.reels).toHaveLength(4);
    expect(new Set(selection.reels.map((r) => r.product.id)).size).toBe(4); // never two Reels for one product
    selection.reels.forEach((reel, k) => {
      expect(selection.feed[reel.feedIndex]).toBe(reel.product);
      expect(FEED_DAY_INDEXES[reel.feedIndex]!).toBeLessThan(REEL_DAY_INDEXES[k]!); // feed post earlier than its Reel
      expect(reel.product.photos.length).toBeGreaterThanOrEqual(2);
    });
    return selection;
  };

  it("picks 10 distinct category-diverse products and gives the Reels to the products with the most photos", () => {
    const photos: Record<string, number> = { a1: 6, b1: 2, c1: 5, d1: 4, a2: 3, b2: 1 };
    const selection = check(selectPlanProducts(pool((id) => photos[id] ?? 1)));
    expect(new Set(selection.feed.map((p) => p.category)).size).toBe(4);
    expect(selection.feed.map((p) => p.id).sort()).toEqual(["a1", "a2", "a3", "b1", "b2", "b3", "c1", "c2", "d1", "d2"]);
    expect(selection.reels.map((r) => r.product.id).sort()).toEqual(["a1", "a2", "c1", "d1"]); // b1 (2 photos) loses to a2 (3)
  });

  it("swaps in reel-capable spares, replacing a feed product of the same category", () => {
    // Round-robin feed = a1 b1 c1 d1 a2 b2 c2 d2 a3 b3; only spares (c3, d3, a4, b4) and b3 have >= 2 photos.
    const photos: Record<string, number> = { b3: 2, c3: 4, d3: 3, a4: 5, b4: 2 };
    const selection = check(selectPlanProducts(pool((id) => photos[id] ?? 1)));
    const ids = selection.feed.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(["c3", "d3", "a4", "b3"]));
    expect(ids).not.toContain("b4"); // swapping stops at 4 reel-capable products
    expect(ids.filter((id) => ["c1", "d1", "a1"].includes(id))).toEqual([]); // each replaced within its own category
    expect(new Set(selection.feed.map((p) => p.category)).size).toBe(4);
  });

  it("moves a Reel product posted too late to the last feed slot before its Reel", () => {
    // Reel-capable feed products sit at feed positions 3, 7, 8, 9 (d1, d2, a3, b3).
    const photos: Record<string, number> = { d1: 2, d2: 3, a3: 4, b3: 5 };
    const selection = check(selectPlanProducts(pool((id) => photos[id] ?? 1)));
    expect(selection.feed.map((p) => p.id)).toEqual(["a1", "b1", "d1", "c1", "d2", "a2", "b2", "a3", "c2", "b3"]);
    expect(selection.reels.map((r) => [r.product.id, r.feedIndex])).toEqual([["d1", 2], ["d2", 4], ["a3", 7], ["b3", 9]]);
  });

  it("blocks below 10 eligible products and below 4 products with >= 2 photos (no 1-photo Reels)", () => {
    expect(selectPlanProducts(pool(() => 3).slice(0, 9))).toEqual({ blocker: "INSUFFICIENT_ELIGIBLE_PRODUCTS:9/10" });
    expect(selectPlanProducts(pool((id) => (["a1", "c2", "d3"].includes(id) ? 4 : 1)))).toEqual({ blocker: "INSUFFICIENT_REEL_PRODUCTS:3/4" });
  });
});

describe("Media Planning Agent - planning", () => {
  it("blocks planning with fewer than 10 eligible products (ineligible products are not counted)", async () => {
    seedProducts(9);
    await expect(generateMediaPlan(db, { generatedBy: actorId }, deps())).rejects.toMatchObject({ blockers: ["INSUFFICIENT_ELIGIBLE_PRODUCTS:9/10"] });
    await expect(generateMediaPlan(db, { generatedBy: actorId }, deps())).rejects.toBeInstanceOf(MediaPlanningBlockedError);
  });

  it("blocks planning when fewer than 4 eligible products have 2+ Ready photos", async () => {
    seedProducts(12, 3);
    await expect(generateMediaPlan(db, { generatedBy: actorId }, deps())).rejects.toMatchObject({ blockers: ["INSUFFICIENT_REEL_PRODUCTS:3/4"] });
    expect(db.select().from(schema.mediaPlans).all()).toHaveLength(0);
  });

  it("never reuses a product from an approved plan or from non-rejected social content", async () => {
    seedProducts(20, 20);
    const first = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    createMediaPlanRepository(db).setPlanStatus(first.id, ["READY_FOR_REVIEW"], { status: "APPROVED" });
    const second = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    const ids = (plan: typeof first) => plan.items.map((item) => item.product.id);
    expect(ids(second).filter((id) => ids(first).includes(id))).toEqual([]);
    const repo = createMediaPlanRepository(db);
    expect(new Set(ids(first)).size).toBe(10);
    expect(ids(first).every((id) => repo.readUsedSocialProductIds().has(id))).toBe(true);
    expect(eligibleProducts([{ id: "used", sku: "U", title: "U", status: "approved", stockQuantity: 1, salePausedAt: null, category: null, brand: null, condition: null, createdAt: "t", photos: [{ id: "p", url: "/x/p.webp", isPrimary: true, sortOrder: 0, processingStatus: "Ready" }] }], "/x", new Set(["used"]))).toEqual([]);
  });

  it("generates a 14-day plan: 10 feed posts + 4 Reels on the fixed layout, from real ERP photos, with policy-labelled times", async () => {
    seedProducts(14);
    const before = productSnapshot();
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    expect(productSnapshot()).toEqual(before);

    expect(plan.status).toBe("READY_FOR_REVIEW");
    expect(plan.copySource).toBe("deterministic");
    expect([plan.startDate, plan.endDate]).toEqual(["2030-10-06", "2030-10-19"]);
    expect(plan.items).toHaveLength(14);
    // Layout: one item per day in order; feed days 1,2,3,5,6,8,9,10,12,13 at the feed slot; Reels on 4,7,11,14 at the Reel slot.
    const policy = recommendPostingHours([], TZ);
    expect(plan.items.map((i) => [i.planDay, i.contentType, i.plannedAt])).toEqual(planDates("2030-10-06", 14).map((date, day) =>
      FEED_DAY_INDEXES.includes(day) ? [day + 1, "FEED_POST", slotFor(date, TZ, policy, "feed")] : [day + 1, "REEL", slotFor(date, TZ, policy, "reel")]));
    expect(reelsOf(plan.items).map((i) => i.planDay)).toEqual([4, 7, 11, 14]);
    // Sun 2030-10-06 11:00 Sofia (UTC+3) = 08:00Z; Wed 19:00 + 90 min = 17:30Z; Sat 2030-10-19 11:00 + 90 min = 09:30Z.
    expect(plan.items[0]!.plannedAt).toBe("2030-10-06T08:00:00.000Z");
    expect(plan.items[3]!.plannedAt).toBe("2030-10-09T17:30:00.000Z");
    expect(plan.items[13]!.plannedAt).toBe("2030-10-19T09:30:00.000Z");
    expectPlanStructure(plan);
    expect(new Set(feedOf(plan.items).map((i) => i.product.category)).size).toBe(3); // category diversity
    // Reels go to the products with the most photos (p-1..p-4: 5, 4, 3, 2 photos).
    expect(reelsOf(plan.items).map((i) => i.product.id).sort()).toEqual(["p-1", "p-2", "p-3", "p-4"]);

    const realPhotoIds = new Set(db.select().from(schema.productPhotos).all().filter((p) => p.processingStatus === "Ready").map((p) => p.id));
    for (const item of plan.items) {
      expect(item.photos.every((p) => realPhotoIds.has(p.id) && p.url?.startsWith("/images/product-photos/"))).toBe(true);
      expect(item.hashtags).toHaveLength(5);
      expect(item.timeBasis).toBe("TIME_RECOMMENDATION_POLICY_BASED");
    }
    expect(plan.timeRecommendation).toBe("TIME_RECOMMENDATION_POLICY_BASED");
    expect(feedOf(plan.items).every((i) => i.postFormat === "SINGLE_IMAGE" && i.photos.length === 1 && i.reusesFeedPost === null)).toBe(true);
    const p1Reel = reelsOf(plan.items).find((i) => i.product.id === "p-1")!;
    expect(p1Reel.photos.map((p) => p.id)).toEqual(["ph-1-0", "ph-1-1", "ph-1-2", "ph-1-3", "ph-1-4"]);
    expect(reelsOf(plan.items).every((r) => r.postFormat === "REEL" && r.hook && r.reel?.status === "PENDING" && r.reel.previewPath === null)).toBe(true);
    expect(plan.rationale.selection).toMatch(/^14 days; 10 feed posts \+ 4 Reels; Reels reuse earlier feed products; 3 categories/);
    expect(plan.items.some((i) => i.product.id === "sold" || i.product.id === "nophoto")).toBe(false);
  });

  it("uses the configured copy provider when available and falls back to fact-only copy on invalid AI output", async () => {
    seedProducts(10);
    const good: MediaCopyProvider = { source: "fake-ai", generate: async (items) => Object.fromEntries(items.map((i) => [i.key, { caption: `Caption for ${i.product.sku}`, hashtags: ["#a1", "#b2", "#c3", "#d4", "#e5"], hook: i.kind === "reel" ? "Look closer" : null, rationale: "fake", frameTexts: null, finalFrameText: i.kind === "reel" ? "Noctella" : null }])) };
    expect((await generateMediaPlan(db, { generatedBy: actorId }, deps({ copyProvider: good }))).items[0]!.caption).toMatch(/^Caption for SKU-/);
    const bad: MediaCopyProvider = { source: "fake-ai", generate: async () => { throw new Error("MEDIA_COPY_PROVIDER_INVALID_RESPONSE"); } };
    expect((await generateMediaPlan(db, { generatedBy: actorId }, deps({ copyProvider: bad }))).copySource).toBe("deterministic_fallback:MEDIA_COPY_PROVIDER_INVALID_RESPONSE");
  });

  it("plan generation never runs FFmpeg: no availability probe, no render, all 4 Reels PENDING, READY_FOR_REVIEW", async () => {
    seedProducts(10);
    const renderSpy = vi.fn(), probeSpy = vi.fn(async () => true);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps({ render: renderSpy, ffmpegAvailable: probeSpy }));
    expect(renderSpy).not.toHaveBeenCalled();
    expect(probeSpy).not.toHaveBeenCalled();
    expect(plan.status).toBe("READY_FOR_REVIEW");
    expect(feedOf(plan.items)).toHaveLength(10);
    expect(reelsOf(plan.items).map((i) => i.reel)).toEqual(Array(4).fill({ status: "PENDING", previewPath: null }));
    expect(readdirSync(assetDir)).toEqual([]);
  });

  it("time recommendation is data-driven only with enough Noctella evidence", () => {
    expect(recommendPostingHours([], TZ).basis).toBe("TIME_RECOMMENDATION_POLICY_BASED");
    const evidence = Array.from({ length: 12 }, (_, i) => ({ publishedAt: zonedTimeToUtc(`2030-09-${String(i + 1).padStart(2, "0")}`, i < 6 ? 20 : 9, 0, TZ), reach: i < 6 ? 500 : 100 }));
    expect(recommendPostingHours(evidence, TZ)).toMatchObject({ basis: "TIME_RECOMMENDATION_DATA_DRIVEN", feedHour: 20 });
  });
});

describe("Media Planning Agent - AI copy normalization", () => {
  const product = { sku: "SKU-1", title: "Field camera", category: "Cameras", brand: "Unknown", condition: null };
  const request = (kind: "feed" | "reel", key = kind): MediaCopyRequestItem => ({ key, kind, product, photoCount: 3, plannedDate: "2030-10-06" });
  const openAi = (items: unknown[]) => new OpenAiMediaCopyProvider({ apiKey: "test-key", model: "test-model" }, (async () => new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ items }) }] }] }), { status: 200 })) as typeof fetch);
  const copy = (key: string, over: Record<string, unknown> = {}) => ({ key, caption: "A field camera.", hashtags: ["#a1", "#b2", "#c3", "#d4", "#e5"], hook: null, rationale: "facts only", frameTexts: null, finalFrameText: null, ...over });

  it("normalizes AI hashtags (hyphens, spaces, missing #, decomposed accents) and clips Reel texts instead of failing", async () => {
    const decomposed = "#Ünïcode".normalize("NFD");
    const out = await openAi([
      copy("feed", { hashtags: ["#vintage-camera", "vintage camera", decomposed, "#VintageCamera", "#a", " #ok_tag "] }),
      copy("reel", { hashtags: ["#x"], hook: "h".repeat(120), finalFrameText: `  ${"f".repeat(90)}`, frameTexts: Array(9).fill("t".repeat(70)) }),
    ]).generate([request("feed"), request("reel")]);
    // De-duplicated case-insensitively, "#a" dropped (< 2 chars), then filled from fact-based defaults; never "#unknown".
    expect(out.feed!.hashtags).toEqual(["#vintagecamera", "#Ünïcode".normalize("NFC"), "#ok_tag", "#noctella", "#cameras"]);
    expect(out.reel!.hashtags).toEqual(["#noctella", "#cameras", "#collectors", "#collectibles", "#curatedfinds"]);
    expect([out.reel!.hook!.length, out.reel!.finalFrameText, out.reel!.frameTexts!.length, out.reel!.frameTexts![0]!.length]).toEqual([80, "f".repeat(60), 6, 60]);
    expect(JSON.stringify(out)).not.toMatch(/#unknown/i);
  });

  it("an unfixable item falls back to deterministic copy with copySource naming the field", async () => {
    await expect(openAi([copy("feed", { caption: "" })]).generate([request("feed")])).rejects.toThrow(/^caption$/);
    seedProducts(10);
    // Answers every requested key; only the first Reel's rationale is over the 600-char limit.
    const provider = new OpenAiMediaCopyProvider({ apiKey: "test-key", model: "test-model" }, (async (_url: unknown, init?: RequestInit) => {
      const keys: string[] = JSON.parse(JSON.parse(String(init!.body)).input[0].content[0].text).items.map((i: { key: string }) => i.key);
      const items = keys.map((key) => copy(key, { rationale: key === "reel-0" ? "r".repeat(700) : "ok" }));
      return new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ items }) }] }] }), { status: 200 });
    }) as typeof fetch);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps({ copyProvider: provider }));
    expect(plan.copySource).toBe("deterministic_fallback:rationale");
    expect(plan.items[0]!.caption).toMatch(/From the Noctella collection/);
  });

  it("deterministic copy never writes a placeholder brand", async () => {
    for (const brand of ["Unknown", "N/A", "-", "  "]) {
      const out = await new DeterministicMediaCopyProvider().generate([{ ...request("feed"), product: { ...product, brand } }]);
      expect(out.feed!.caption).not.toMatch(/Brand:/);
      expect(out.feed!.hashtags.join(" ")).not.toMatch(/#unknown|#na\b/i);
      expect(out.feed!.hashtags).toHaveLength(5);
    }
    const real = await new DeterministicMediaCopyProvider().generate([{ ...request("feed"), product: { ...product, brand: "Olympus" } }]);
    expect(real.feed!.caption).toMatch(/Brand: Olympus\./);
    expect(real.feed!.hashtags).toContain("#olympus");
  });
});

describe("Media Planning Agent - Reel renderer", () => {
  it("builds a 9:16 ~8s H.264 command from real photo files and returns a validated MP4 reference", async () => {
    const args = buildFfmpegArgs({ photoPaths: ["/a.webp", "/b.webp", "/c.webp", "/d.webp"], outputPath: "/out.mp4", hookText: "Look: closer \"now\"", finalText: "Noctella", fontFile: "/fonts/f.ttf" });
    const filter = args[args.indexOf("-filter_complex") + 1]!;
    expect(args.filter((a) => a === "-i")).toHaveLength(4);
    expect(filter).toContain("crop=1080:1920");
    expect(filter.match(/xfade=transition=fade/g)).toHaveLength(3);
    expect(filter).toContain("text='Look closer now'");
    expect(args).toEqual(expect.arrayContaining(["-t", "8", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", "-an", "/out.mp4"]));
    // PR #309 Linux normalization: constant fps + timebase on every xfade input.
    expect(filter.match(/fps=30,settb=1\/30\[v\d\]/g)).toHaveLength(4);
    // Memory safety: one decoder/filter/encoder thread, light preset, no lookahead/B-frames.
    expect(args.slice(0, 6)).toEqual(["-y", "-hide_banner", "-loglevel", "error", "-filter_complex_threads", "1"]);
    expect(args.filter((a, i) => a === "-threads" && args[i + 1] === "1")).toHaveLength(5);
    expect(args).toEqual(expect.arrayContaining(["-filter_threads", "1", "-preset", "veryfast", "-x264-params", "rc-lookahead=0:sync-lookahead=0:ref=1:bframes=0"]));
    expect(args).not.toContain("medium");
    expect(args[args.indexOf("-c:v") + 1]).toBe("libx264");

    const dir = mkdtempSync(path.join(tmpdir(), "reel-")), out = path.join(dir, "r.mp4");
    const written: string[] = [];
    expect(await renderReel({ photoPaths: ["/a.webp"], outputPath: out }, { run: async (c, a, t) => { written.push(a[a.length - 1]!); await fakeFfmpeg(c, a, t); } })).toEqual({ path: out, bytes: 24 });
    expect(written).toEqual([partialReelPath(out)]); // FFmpeg writes a partial file, renamed only after validation
    expect(readFileSync(out).subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect(readdirSync(dir)).toEqual(["r.mp4"]);
    await expect(renderReel({ photoPaths: ["/a.webp"], outputPath: out }, { run: async (_c, a) => writeFileSync(a[a.length - 1]!, "not a video") })).rejects.toThrow("REEL_RENDER_INVALID_OUTPUT");
    await expect(renderReel({ photoPaths: ["/a.webp"], outputPath: out }, { run: async (_c, a) => { writeFileSync(a[a.length - 1]!, "half"); throw new Error("spawn ENOENT"); } })).rejects.toThrow("REEL_RENDER_FAILED");
    expect(readdirSync(dir)).toEqual(["r.mp4"]); // failed/invalid partials are removed, never promoted
    expect(readFileSync(out).subarray(4, 8).toString("ascii")).toBe("ftyp");
  });

  it("explicit render: RENDERED on success, RENDER_FAILED on failure, RENDERER_UNAVAILABLE without ffmpeg - with bounded logs", async () => {
    seedProducts(10);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    const reel = reelsOf(plan.items)[0]!, reelId = reel.id;
    const reelOf = (p: Awaited<ReturnType<typeof renderPlanReel>>) => p.items.find((i) => i.id === reelId)!.reel;

    const renderSpy = vi.fn(async () => { throw new Error("REEL_RENDER_FAILED: x".padEnd(1000, "y")); });
    expect(reelOf(await renderPlanReel(db, plan.id, reelId, deps({ render: renderSpy })))).toEqual({ status: "RENDER_FAILED", previewPath: null });
    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(reelOf(await renderPlanReel(db, plan.id, reelId, deps({ ffmpegAvailable: async () => false })))).toEqual({ status: "RENDERER_UNAVAILABLE", previewPath: null });
    const done = await renderPlanReel(db, plan.id, reelId, deps());
    expect(reelOf(done)).toMatchObject({ status: "RENDERED", previewPath: expect.stringContaining("/reel") });
    // One explicit action renders one Reel only.
    expect(reelsOf(done.items).filter((i) => i.reel!.status === "PENDING")).toHaveLength(3);

    const events = log.mock.calls.map((c) => JSON.parse(String(c[0])));
    expect(events.map((e) => e.event)).toEqual(["reel_render_started", "reel_render_failed", "reel_render_started", "reel_render_completed"]);
    expect(events[0]).toMatchObject({ planId: plan.id, itemId: reelId, photoCount: reel.photos.length, width: 1080, height: 1920, fps: 30, duration: 8, ffmpegSource: expect.any(String) });
    expect(events[1].reason.length).toBeLessThanOrEqual(300);
    expect(events[3]).toMatchObject({ itemId: reelId, outputBytes: 24, elapsedMs: expect.any(Number) });
  });

  it("only one Reel render runs at a time (memory peak is never multiplied), also across different Reels", async () => {
    seedProducts(10);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    const [reelA, reelB] = reelsOf(plan.items);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const slow = deps({ render: async (input, options) => { await gate; return renderReel(input, { ...options, run: fakeFfmpeg }); } });
    const first = renderPlanReel(db, plan.id, reelA!.id, slow);
    await new Promise((r) => setTimeout(r, 0));
    await expect(renderPlanReel(db, plan.id, reelA!.id, deps())).rejects.toThrow(/already running/);
    await expect(renderPlanReel(db, plan.id, reelB!.id, deps())).rejects.toThrow(/already running/);
    release();
    expect((await first).items.find((i) => i.id === reelA!.id)!.reel!.status).toBe("RENDERED");
  });
});

describe("Media Planning Agent - review, approval and Social Agent hand-off", () => {
  it("owner can edit product/photo/caption/hashtags/time before approval; not after", async () => {
    seedProducts(12);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    const reels = reelsOf(plan.items);
    // A feed post that no Reel depends on.
    const item = feedOf(plan.items).find((f) => !reels.some((r) => r.product.id === f.product.id))!;
    const unused = Array.from({ length: 12 }, (_, n) => `p-${n + 1}`).find((id) => !plan.items.some((i) => i.product.id === id))!;
    const edited = editMediaPlanItem(db, plan.id, item.id, { expectedVersion: item.version, productId: unused, caption: "Owner caption", hashtags: ["#owner", "#edit"], plannedAt: "2030-10-30T15:15:00.000Z" }, deps());
    const editedItem = edited.items.find((i) => i.id === item.id)!;
    expect(editedItem).toMatchObject({ product: { id: unused }, caption: "Owner caption", hashtags: ["#owner", "#edit"], plannedAt: "2030-10-30T15:15:00.000Z", timeBasis: "OWNER_EDITED", status: "EDITED" });
    expect(() => editMediaPlanItem(db, plan.id, item.id, { expectedVersion: item.version, caption: "stale" }, deps())).toThrow(/changed/);
    expect(() => editMediaPlanItem(db, plan.id, item.id, { expectedVersion: editedItem.version, photoIds: ["ph-pending"] }, deps())).toThrow(/photos/);
    const reel = reels[0]!;
    expect(editMediaPlanItem(db, plan.id, reel.id, { expectedVersion: reel.version, photoIds: reel.photos.slice(0, 2).map((p) => p.id) }, deps()).items.find((i) => i.id === reel.id)!.reel!.status).toBe("RENDER_REQUIRED");

    await renderReels(plan.id);
    approveMediaPlan(db, plan.id, actorId, deps());
    expect(() => editMediaPlanItem(db, plan.id, item.id, { expectedVersion: 99, caption: "late" }, deps())).toThrow(/awaiting review/);
  });

  it("Reel edits: only an earlier feed product of this plan with 2+ photos and no other Reel; feed edits a Reel depends on are refused", async () => {
    seedProducts(12, 12);
    insertProduct("extra-3", 3, { categoryId: "cat-0" });
    insertProduct("extra-1", 1, { categoryId: "cat-0" });
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    const feed = feedOf(plan.items), reels = reelsOf(plan.items);
    const edit = (id: string, body: Record<string, unknown>) => editMediaPlanItem(db, plan.id, id, { expectedVersion: getLatestMediaPlan(db)!.items.find((i) => i.id === id)!.version, ...body }, deps());
    const [r0, , , r3] = reels as [typeof reels[0], typeof reels[0], typeof reels[0], typeof reels[0]];

    expect(() => edit(r0.id, { productId: "extra-3" })).toThrow(/feed products whose feed post is earlier/); // not a feed product of the plan
    expect(() => edit(r0.id, { productId: "extra-1" })).toThrow(/at least 2 ready photos/);
    expect(() => edit(r0.id, { productId: reels[1]!.product.id })).toThrow(/only one Reel/);
    expect(() => edit(r0.id, { plannedAt: "2030-10-05T20:00:00.000Z" })).toThrow(/feed post is earlier/); // before its own feed post
    expect(() => edit(r0.id, { photoIds: [r0.photos[0]!.id] })).toThrow(/at least 2 photos/);

    // The last Reel may switch to any other earlier feed product that no Reel uses.
    const free = feed.find((f) => !reels.some((r) => r.product.id === f.product.id))!;
    const switched = edit(r3.id, { productId: free.product.id }).items.find((i) => i.id === r3.id)!;
    expect(switched).toMatchObject({ product: { id: free.product.id }, reel: { status: "RENDER_REQUIRED" }, reusesFeedPost: { itemId: free.id, planDay: free.planDay } });
    expect(switched.photos.length).toBeGreaterThanOrEqual(2);

    // Feed side: changing (or moving past its Reel) a feed post a Reel depends on is refused.
    const source0 = feed.find((f) => f.product.id === r0.product.id)!;
    expect(() => edit(source0.id, { productId: "extra-3" })).toThrow(/without an earlier feed post of its product; change that Reel's product first/);
    expect(() => edit(source0.id, { plannedAt: "2030-10-30T16:00:00.000Z" })).toThrow(/change that Reel's product first/);
    expect(() => edit(free.id, { productId: feed.find((f) => f.id !== free.id)!.product.id })).toThrow(/different product/);
    // The feed post r3 used before the switch is free now and can change product.
    const formerSource = feed.find((f) => f.product.id === r3.product.id)!;
    expect(edit(formerSource.id, { productId: "extra-3" }).items.find((i) => i.id === formerSource.id)!.product.id).toBe("extra-3");
    expectPlanStructure(getLatestMediaPlan(db)!);
  });

  it("cannot schedule an unapproved or rejected plan", async () => {
    seedProducts(10);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    await expect(scheduleMediaPlan(db, plan.id, actorId, deps())).rejects.toThrow(/approved plan/);
    rejectMediaPlan(db, plan.id, deps());
    await expect(scheduleMediaPlan(db, plan.id, actorId, deps())).rejects.toThrow(/approved plan/);
    expect(db.select().from(schema.socialContents).all()).toHaveLength(0);
  });

  it("full pilot: render 4 Reels -> approve -> hand-off schedules all 14 items once, idempotently, and never publishes", async () => {
    seedProducts(10);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    await renderReels(plan.id);
    approveMediaPlan(db, plan.id, actorId, deps());
    const scheduled = await scheduleMediaPlan(db, plan.id, actorId, deps());

    expect(scheduled.status).toBe("SCHEDULED");
    expect(scheduled.items.every((i) => i.status === "SCHEDULED" && i.socialChain.publishScheduleId)).toBe(true);
    expect(chainCounts()).toEqual([14, 14, 14, 14]);
    const contents = db.select().from(schema.socialContents).all();
    expect(new Set(contents.map((c) => c.concept)).size).toBe(14); // one chain record per plan item
    expect(contents.every((c) => c.status === "approved" && c.concept?.startsWith("media-plan-item:"))).toBe(true);
    expect(contents.filter((c) => c.contentType === "reel")).toHaveLength(4);
    // A Reel and its feed post are two contents of the same product (no duplicate-product guard in the chain).
    for (const reel of reelsOf(scheduled.items)) {
      const reelContent = contents.find((c) => c.id === reel.socialChain.socialContentId)!;
      expect(reelContent.contentType).toBe("reel");
      expect(contents.filter((c) => c.productId === reel.product.id).map((c) => c.contentType).sort()).toEqual(["post", "reel"]);
      expect(db.select().from(schema.socialPreparedImages).all().find((p) => p.contentId === reelContent.id)).toMatchObject({ recipeVersion: "instagram-reel-v1", outputPath: `/media/reels/reel-${reel.id}.mp4` });
    }
    expect(contents[0]!.caption).toMatch(/#noctella/);
    const schedules = db.select().from(schema.socialPublishSchedules).all();
    expect(schedules.map((s) => s.requestedPublicationAt).sort()).toEqual(scheduled.items.map((i) => i.plannedAt).sort());
    expect(db.select().from(schema.socialContentApprovals).all().map((a) => a.requestId).sort()).toEqual(scheduled.items.map((i) => deterministicRequestId(i.id, "approval")).sort());

    // Repeat approval and scheduling: no duplicates anywhere.
    approveMediaPlan(db, plan.id, actorId, deps());
    await scheduleMediaPlan(db, plan.id, actorId, deps());
    expect(chainCounts()).toEqual([14, 14, 14, 14]);
    expect(db.select().from(schema.backgroundJobs).all()).toHaveLength(0);
    expect(publishing.publishInstagramImage).not.toHaveBeenCalled();
    expect(jobs.enqueueJob).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a hand-off interrupted after content creation resumes without duplicating content", async () => {
    seedProducts(10);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    await renderReels(plan.id);
    approveMediaPlan(db, plan.id, actorId, deps());
    render.mockRejectedValueOnce(new Error("disk full"));
    await expect(scheduleMediaPlan(db, plan.id, actorId, deps())).rejects.toThrow();
    expect(db.select().from(schema.socialContents).all()).toHaveLength(1);
    await scheduleMediaPlan(db, plan.id, actorId, deps());
    expect(chainCounts()).toEqual([14, 14, 14, 14]);
  });

  it("approval needs all 4 rendered MP4s (3/4 is refused, no image fallback); a failed re-render after approval stops the hand-off at that Reel", async () => {
    seedProducts(10);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    const reels = reelsOf(plan.items);
    expect(() => approveMediaPlan(db, plan.id, actorId, deps())).toThrow("Render every Reel before approving the plan (0/4 rendered)");
    await renderReels(plan.id, 3);
    expect(() => approveMediaPlan(db, plan.id, actorId, deps())).toThrow("Render every Reel before approving the plan (3/4 rendered)");
    await renderPlanReel(db, plan.id, reels[3]!.id, deps({ ffmpegAvailable: async () => false }));
    expect(() => approveMediaPlan(db, plan.id, actorId, deps())).toThrow(/\(3\/4 rendered\)/);
    await expect(scheduleMediaPlan(db, plan.id, actorId, deps())).rejects.toThrow(/approved plan/);
    expect(getLatestMediaPlan(db)!.status).toBe("READY_FOR_REVIEW");
    expect(db.select().from(schema.socialContents).all()).toHaveLength(0);

    await renderPlanReel(db, plan.id, reels[3]!.id, deps());
    approveMediaPlan(db, plan.id, actorId, deps());
    // Defense in depth: the day-4 Reel's re-render fails after approval -> hand-off stops before it (days 1-3 scheduled).
    await renderPlanReel(db, plan.id, reels[0]!.id, deps({ render: async () => { throw new Error("REEL_RENDER_FAILED"); } }));
    await expect(scheduleMediaPlan(db, plan.id, actorId, deps())).rejects.toThrow(/not rendered/);
    const partial = getLatestMediaPlan(db)!;
    expect(partial.status).toBe("APPROVED");
    expect(partial.items.filter((i) => i.status === "SCHEDULED").map((i) => i.planDay)).toEqual([1, 2, 3]);
    expect((await getMediaPlannerReadiness(db, deps())).blockers).toEqual(expect.arrayContaining(["PLAN_APPROVED_NOT_SCHEDULED", "PLAN_PARTIALLY_SCHEDULED:3/14", "REEL_RENDER_FAILED"]));
    expect(db.select().from(schema.socialContents).all().some((c) => c.contentType === "reel")).toBe(false);
    await renderPlanReel(db, plan.id, reels[0]!.id, deps());
    const done = await scheduleMediaPlan(db, plan.id, actorId, deps());
    expect(done.status).toBe("SCHEDULED");
    expect(done.items.every((i) => i.status === "SCHEDULED")).toBe(true);
    await expect(renderPlanReel(db, plan.id, reels[0]!.id, deps())).rejects.toThrow(/before scheduling|re-rendered/);
  });

  it("an approved plan with no Social Agent links can be withdrawn and its 10 products return to the pool", async () => {
    seedProducts(12);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    await renderReels(plan.id);
    approveMediaPlan(db, plan.id, actorId, deps());
    const repo = createMediaPlanRepository(db);
    const productIds = [...new Set(plan.items.map((i) => i.product.id))];
    expect(productIds).toHaveLength(10);
    expect(productIds.every((id) => repo.readUsedSocialProductIds().has(id))).toBe(true);
    await expect(generateMediaPlan(db, { generatedBy: actorId }, deps())).rejects.toMatchObject({ blockers: ["INSUFFICIENT_ELIGIBLE_PRODUCTS:2/10"] });

    expect(rejectMediaPlan(db, plan.id, deps()).status).toBe("REJECTED");
    expect(productIds.some((id) => repo.readUsedSocialProductIds().has(id))).toBe(false);
    expect((await generateMediaPlan(db, { generatedBy: actorId }, deps())).status).toBe("READY_FOR_REVIEW");
    expect(db.select().from(schema.socialContents).all()).toHaveLength(0);
  });

  it("withdrawal is refused once any item is linked to the Social Agent chain", async () => {
    seedProducts(10);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    await renderReels(plan.id);
    approveMediaPlan(db, plan.id, actorId, deps());
    render.mockRejectedValueOnce(new Error("disk full")); // hand-off stops after the first content is linked
    await expect(scheduleMediaPlan(db, plan.id, actorId, deps())).rejects.toThrow();
    expect(() => rejectMediaPlan(db, plan.id, deps())).toThrow(/partly handed off/);
    expect(getLatestMediaPlan(db)!.status).toBe("APPROVED");
  });

  it("a delayed hand-off of a 14-day plan re-slots past items in order, one feed post per day, Reels after their feed posts, idempotent on retry", async () => {
    seedProducts(10);
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, deps());
    await renderReels(plan.id);
    approveMediaPlan(db, plan.id, actorId, deps());
    // Tue 2030-10-08 19:30 Sofia: the feed posts of days 1-3 (Sun 11:00, Mon/Tue 19:00) are past.
    const late = deps({ now: () => new Date("2030-10-08T16:30:00.000Z") });
    const original = getLatestMediaPlan(db)!.items;

    render.mockRejectedValueOnce(new Error("disk full")); // first attempt fails after re-slotting was recorded
    await expect(scheduleMediaPlan(db, plan.id, actorId, late)).rejects.toThrow();
    expect(chainCounts()).toEqual([1, 0, 0, 0]);
    const resloted = getLatestMediaPlan(db)!;
    const at = (id: string) => resloted.items.find((i) => i.id === id)!;
    // Wed 10-09 19:00 (a Reel day, no feed post), then Sat 10-12 11:00 and Wed 10-16 19:00: Thu/Fri/Sun-Tue keep their own posts.
    expect(original.slice(0, 3).map((i) => at(i.id).plannedAt)).toEqual(["2030-10-09T16:00:00.000Z", "2030-10-12T08:00:00.000Z", "2030-10-16T16:00:00.000Z"]);
    expect(original.slice(0, 3).every((i) => at(i.id).timeBasis === "RESCHEDULED_AFTER_DELAY" && /Re-slotted at hand-off/.test(at(i.id).rationale))).toBe(true);
    for (const item of feedOf(original).slice(3)) expect(at(item.id)).toMatchObject({ plannedAt: item.plannedAt, timeBasis: "TIME_RECOMMENDATION_POLICY_BASED" });
    expect(resloted.items.every((i) => Date.parse(i.plannedAt) > Date.parse("2030-10-08T16:30:00.000Z"))).toBe(true);
    expect(new Set(reelsOf(resloted.items).map((i) => localDateOf(i.plannedAt, TZ))).size).toBe(4);
    expectPlanStructure(resloted);

    const done = await scheduleMediaPlan(db, plan.id, actorId, late);
    expect(done.status).toBe("SCHEDULED");
    expect(done.items.every((i) => i.status === "SCHEDULED")).toBe(true);
    expect(done.items.map((i) => i.plannedAt)).toEqual(resloted.items.map((i) => i.plannedAt)); // retry never re-slots again
    expect(db.select().from(schema.socialPublishSchedules).all().map((s) => s.requestedPublicationAt).sort()).toEqual(done.items.map((i) => i.plannedAt).sort());
    expect(chainCounts()).toEqual([14, 14, 14, 14]);
    await scheduleMediaPlan(db, plan.id, actorId, deps({ now: () => new Date("2030-10-25T12:00:00.000Z") }));
    expect(chainCounts()).toEqual([14, 14, 14, 14]);
    expect(getLatestMediaPlan(db)!.items.map((i) => i.plannedAt)).toEqual(done.items.map((i) => i.plannedAt));
    expect(publishing.publishInstagramImage).not.toHaveBeenCalled();
  });

  it("re-slotting (pure): weekday/weekend slots, Reel +90 min, locked and future items untouched, across the Europe/Sofia DST end", () => {
    const policy = recommendPostingHours([], TZ);
    // Fri 2030-10-25 21:00 EEST; DST ends Sun 2030-10-27 04:00 -> EET (UTC+2).
    const result = reslotDelayedItems([
      { id: "a", kind: "feed", plannedAt: "2030-10-24T16:00:00.000Z", locked: false },
      { id: "b", kind: "feed", plannedAt: "2030-10-25T16:00:00.000Z", locked: false },
      { id: "r", kind: "reel", plannedAt: "2030-10-25T17:30:00.000Z", locked: false },
      { id: "c", kind: "feed", plannedAt: "2030-10-23T16:00:00.000Z", locked: true },
      { id: "s", kind: "feed", plannedAt: "2030-10-26T08:00:00.000Z", locked: false },
    ], new Date("2030-10-25T18:00:00.000Z"), TZ, policy, "2030-10-26");
    expect(Object.fromEntries(result.plannedAt)).toEqual({
      a: "2030-10-27T09:00:00.000Z", // Sat is taken by "s" -> Sun 11:00 EET
      b: "2030-10-28T17:00:00.000Z", // Mon 19:00 EET
      r: "2030-10-28T18:30:00.000Z", // Reel: Mon 19:00 + 90 min, the day of the item before it
    });
    expect(result.endDate).toBe("2030-10-28");
    expect(reslotDelayedItems([{ id: "x", kind: "feed", plannedAt: "2030-10-26T08:00:00.000Z", locked: false }], new Date("2030-10-25T18:00:00.000Z"), TZ, policy, "2030-10-26"))
      .toEqual({ plannedAt: new Map(), endDate: "2030-10-26" });
  });

  it("re-slotting (pure) the 14-day layout: one feed post and one Reel per day; a Reel whose feed post moved past it moves after it", () => {
    const policy = recommendPostingHours([], TZ);
    const dates = planDates("2030-10-06", 14);
    const feed = FEED_DAY_INDEXES.map((day, i) => ({ id: `f${i}`, kind: "feed" as const, plannedAt: slotFor(dates[day]!, TZ, policy, "feed"), locked: false }));
    // r0 <- f1 (day 2), r1 <- f2 (day 3), r2 <- f0 (day 1), r3 <- f4 (day 6).
    const reels = REEL_DAY_INDEXES.map((day, k) => ({ id: `r${k}`, kind: "reel" as const, plannedAt: slotFor(dates[day]!, TZ, policy, "reel"), locked: false, after: ["f1", "f2", "f0", "f4"][k]! }));
    const items = [...feed, ...reels].sort((a, b) => Date.parse(a.plannedAt) - Date.parse(b.plannedAt));
    const now = new Date("2030-10-08T16:30:00.000Z");
    const result = reslotDelayedItems(items, now, TZ, policy, "2030-10-19");
    expect(Object.fromEntries(result.plannedAt)).toEqual({
      f0: "2030-10-09T16:00:00.000Z", // Wed (Reel day 4, no feed post)
      f1: "2030-10-12T08:00:00.000Z", // Sat 11:00 (Reel day 7)
      f2: "2030-10-16T16:00:00.000Z", // Wed (Reel day 11)
      r0: "2030-10-17T17:30:00.000Z", // its f1 moved past it; Wed 10-16 already has r2 -> Thu 20:30
      r1: "2030-10-18T17:30:00.000Z", // its f2 moved past it -> next day without a Reel, Fri 20:30
    });
    expect(result.endDate).toBe("2030-10-19");
    const final = items.map((i) => ({ ...i, plannedAt: result.plannedAt.get(i.id) ?? i.plannedAt }));
    const daysOf = (kind: string) => final.filter((i) => i.kind === kind).map((i) => localDateOf(i.plannedAt, TZ));
    expect(new Set(daysOf("feed")).size).toBe(10);
    expect(new Set(daysOf("reel")).size).toBe(4);
    for (const reel of final.filter((i) => i.kind === "reel")) expect(Date.parse(reel.plannedAt)).toBeGreaterThan(Date.parse(final.find((f) => f.id === (reel as { after?: string }).after)!.plannedAt));
    expect(final.every((i) => Date.parse(i.plannedAt) > now.getTime())).toBe(true);
  });

  it("readiness reports counts and blockers without secrets", async () => {
    seedProducts(4);
    const empty = await getMediaPlannerReadiness(db, deps({ ffmpegAvailable: async () => false }));
    expect(empty).toMatchObject({ eligibleProductCount: 4, requiredProductCount: 10, ffmpegAvailable: false, planExists: false, feedPostsScheduled: 0, feedPostsRequired: 10, reelScheduled: false, reelsScheduled: 0, reelsRequired: 4, reelPublishingSupported: true, technicallyReady: false, ready: false });
    expect(empty.blockers).not.toContain("MANUAL_PUBLISH_REQUIRED");
    expect(empty.blockers).toEqual(expect.arrayContaining(["INSUFFICIENT_ELIGIBLE_PRODUCTS:4/10", "INSTAGRAM_PUBLISHING_NOT_READY", "REEL_RENDERER_UNAVAILABLE", "NO_PLAN"]));
    expect(JSON.stringify(empty)).not.toMatch(/token|secret|password/i);
  });

  it("readiness is fully ready only when inventory, Instagram, ffmpeg, asset dir, video delivery and a 14/14 scheduled plan are all in place", async () => {
    vi.stubEnv("MARKETPLACE_CREDENTIAL_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
    const { encryptCredential } = await import("../src/services/credentialEncryption");
    const { INSTAGRAM_VAULT_ACCOUNT_ID } = await import("../src/integrations/instagram/types");
    db.insert(schema.marketplaceConnections).values({ id: "ig", channel: "instagram", accountLabel: "vault", status: "connected", externalAccountId: INSTAGRAM_VAULT_ACCOUNT_ID, encryptedAccessToken: encryptCredential("test-only") }).run();
    seedProducts(10);
    const ready = deps({ env: { ...process.env, MEDIA_ASSET_DIR: assetDir, PUBLIC_API_ORIGIN: "https://api.example.test", INSTAGRAM_API_VERSION: "v24.0", INSTAGRAM_MEDIA_ALLOWED_HOSTS: "api.example.test", INSTAGRAM_ALLOWED_ACCOUNT_IDS: INSTAGRAM_VAULT_ACCOUNT_ID, DATABASE_DRIVER: "test-memory" } });
    const before = await getMediaPlannerReadiness(db, ready);
    expect(before).toMatchObject({ technicallyReady: true, ready: false, ffmpegAvailable: true, mediaAssetDirWritable: true, publicVideoDeliveryReady: true, instagramPublishingReady: true, blockers: ["NO_PLAN"] });
    const plan = await generateMediaPlan(db, { generatedBy: actorId }, ready);
    // A generated plan with PENDING Reels is workflow state, not an infrastructure failure.
    expect(await getMediaPlannerReadiness(db, ready)).toMatchObject({ technicallyReady: true, ready: false, ffmpegAvailable: true, planStatus: "READY_FOR_REVIEW", reelAssetStatus: "PENDING", blockers: ["PLAN_READY_FOR_REVIEW", "REEL_PENDING"] });
    await renderReels(plan.id, 3);
    expect(await getMediaPlannerReadiness(db, ready)).toMatchObject({ reelAssetStatus: "PENDING" }); // RENDERED only once all 4 are rendered
    await renderReels(plan.id);
    expect(await getMediaPlannerReadiness(db, ready)).toMatchObject({ reelAssetStatus: "RENDERED" });
    approveMediaPlan(db, plan.id, actorId, ready);
    // Approved but not handed off: nothing would publish, so the pilot is not ready.
    expect(await getMediaPlannerReadiness(db, ready)).toMatchObject({ technicallyReady: true, ready: false, planStatus: "APPROVED", feedPostsScheduled: 0, reelsScheduled: 0, reelScheduled: false, blockers: ["PLAN_APPROVED_NOT_SCHEDULED"] });
    await scheduleMediaPlan(db, plan.id, actorId, ready);
    expect(await getMediaPlannerReadiness(db, ready)).toMatchObject({ ready: true, blockers: [], feedPostsScheduled: 10, feedPostsRequired: 10, reelsScheduled: 4, reelsRequired: 4, reelScheduled: true, planStatus: "SCHEDULED" });
  });
});
