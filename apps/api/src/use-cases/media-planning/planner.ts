import { z } from "zod";

/**
 * Media Planning Agent (pure): selects ERP products and their REAL stored photos for a 14-day
 * Instagram plan (10 feed posts + 4 Reels) and recommends posting times. Deterministic - the AI is
 * only used later for copy. Never invents products or images; never publishes.
 */

/** Plan layout (owner decision): 14 days, 10 feed posts, 4 Reels; each Reel reuses an earlier feed product. */
export const PLAN_DAYS = 14;
export const FEED_POSTS = 10;
export const REELS = 4;
/** Zero-based day offsets from the start date (day 1 = 0): feed posts on days 1, 2, 3, 5, 6, 8, 9, 10, 12, 13. */
export const FEED_DAY_INDEXES: readonly number[] = Object.freeze([0, 1, 2, 4, 5, 7, 8, 9, 11, 12]);
/** Reels on days 4, 7, 11, 14 (no feed post on those days). */
export const REEL_DAY_INDEXES: readonly number[] = Object.freeze([3, 6, 10, 13]);
/** A plan uses 10 distinct products (the Reels reuse 4 of them). */
export const MIN_ELIGIBLE_PRODUCTS = FEED_POSTS;
/** A Reel shows more of its product's real photos: never a 1-photo Reel. */
export const MIN_REEL_PHOTOS = 2;
export const REEL_MAX_PHOTOS = 6;
export const ELIGIBLE_PRODUCT_STATUSES = ["published", "approved"] as const;
export const HASHTAGS_PER_ITEM = 5;
export const DEFAULT_PLANNER_TIMEZONE = "Europe/Sofia";

export interface PlannerPhoto { readonly id: string; readonly url: string; readonly isPrimary: boolean; readonly sortOrder: number }
export interface EligibleProduct {
  readonly id: string; readonly sku: string; readonly title: string; readonly category: string | null; readonly brand: string | null;
  readonly condition: string | null; readonly createdAt: string; readonly photos: readonly PlannerPhoto[];
}
export interface PlannerProductRow {
  readonly id: string; readonly sku: string; readonly title: string; readonly status: string; readonly stockQuantity: number; readonly salePausedAt: string | null;
  readonly category: string | null; readonly brand: string | null; readonly condition: string | null; readonly createdAt: string;
  readonly photos: readonly (PlannerPhoto & { readonly processingStatus: string | null })[];
}

/** Eligible = active inventory (published/approved), in stock, not paused, with at least one Ready stored photo. */
export function eligibleProducts(rows: readonly PlannerProductRow[], photoPathPrefix: string, alreadyUsedProductIds: ReadonlySet<string> = new Set()): EligibleProduct[] {
  return rows
    .filter((p) => (ELIGIBLE_PRODUCT_STATUSES as readonly string[]).includes(p.status) && p.stockQuantity > 0 && !p.salePausedAt && !alreadyUsedProductIds.has(p.id))
    .map((p) => ({ ...p, photos: p.photos.filter((ph) => ph.processingStatus === "Ready" && ph.url.startsWith(`${photoPathPrefix}/`)).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)) }))
    .filter((p) => p.photos.length > 0);
}

export interface PlanSelection {
  /** Feed products in feed-day order (feed[i] is posted on FEED_DAY_INDEXES[i]). */
  readonly feed: EligibleProduct[];
  /** Reel k (on REEL_DAY_INDEXES[k]) reuses feed[feedIndex], whose feed post is earlier. */
  readonly reels: { readonly product: EligibleProduct; readonly feedIndex: number }[];
}
const categoryOf = (p: EligibleProduct) => p.category ?? "~uncategorised";
const reelCapable = (p: EligibleProduct) => p.photos.length >= MIN_REEL_PHOTOS;
/** Number of feed posts before Reel day `reelDay`: the Reel's product must be among them. */
const feedPostsBefore = (reelDay: number) => FEED_DAY_INDEXES.filter((d) => d < reelDay).length;

/**
 * Category-diverse order: round-robin across categories (alphabetical), newest product first
 * within a category; the first 10 are the feed products. When fewer than 4 of them have >= 2 Ready
 * photos, reel-capable spares replace non-capable feed products (same category first, otherwise the
 * most repeated category). The Reels go to the feed products with the most photos, and feed posts
 * are ordered so every Reel's product is posted earlier. No product is used by two Reels.
 */
export function selectPlanProducts(products: readonly EligibleProduct[]): PlanSelection | { blocker: string } {
  if (products.length < MIN_ELIGIBLE_PRODUCTS) return { blocker: `INSUFFICIENT_ELIGIBLE_PRODUCTS:${products.length}/${MIN_ELIGIBLE_PRODUCTS}` };
  const capableCount = products.filter(reelCapable).length;
  if (capableCount < REELS) return { blocker: `INSUFFICIENT_REEL_PRODUCTS:${capableCount}/${REELS}` };
  const byCategory = new Map<string, EligibleProduct[]>();
  for (const p of [...products].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.sku.localeCompare(b.sku))) byCategory.set(categoryOf(p), [...(byCategory.get(categoryOf(p)) ?? []), p]);
  const queues = [...byCategory.keys()].sort().map((k) => [...byCategory.get(k)!]);
  const ordered: EligibleProduct[] = [];
  while (queues.some((q) => q.length)) for (const q of queues) { const next = q.shift(); if (next) ordered.push(next); }

  const feed = ordered.slice(0, FEED_POSTS);
  for (const spare of ordered.slice(FEED_POSTS).filter(reelCapable)) {
    if (feed.filter(reelCapable).length >= REELS) break;
    const inFeed = (category: string) => feed.filter((p) => categoryOf(p) === category).length;
    const replaceable = feed.map((p, i) => ({ p, i })).filter(({ p }) => !reelCapable(p));
    const target = replaceable.find(({ p }) => categoryOf(p) === categoryOf(spare))
      ?? [...replaceable].sort((a, b) => inFeed(categoryOf(b.p)) - inFeed(categoryOf(a.p)) || b.i - a.i)[0]!;
    feed[target.i] = spare;
  }

  const photoScore = (p: EligibleProduct) => Math.min(p.photos.length, REEL_MAX_PHOTOS);
  const order = [...feed];
  const reelProducts = feed.filter(reelCapable).sort((a, b) => photoScore(b) - photoScore(a) || feed.indexOf(a) - feed.indexOf(b)).slice(0, REELS)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  // Reel k takes the k-th Reel product in feed order; one posted too late moves forward to the last
  // feed slot before its Reel (earlier Reel products sit before that slot, so they stay valid).
  reelProducts.forEach((p, k) => {
    const limit = feedPostsBefore(REEL_DAY_INDEXES[k]!);
    if (order.indexOf(p) >= limit) { order.splice(order.indexOf(p), 1); order.splice(limit - 1, 0, p); }
  });
  return { feed: order, reels: reelProducts.map((product) => ({ product, feedIndex: order.indexOf(product) })) };
}

export interface PlanStructureItem { readonly id: string; readonly kind: "feed" | "reel"; readonly productId: string; readonly plannedAt: string }
export type PlanStructureViolation = "DUPLICATE_FEED_PRODUCT" | "DUPLICATE_REEL_PRODUCT" | "REEL_WITHOUT_EARLIER_FEED_POST";
/** Owner-decision invariants: distinct feed products, one Reel per product, every Reel after its product's feed post. */
export function planStructureViolation(items: readonly PlanStructureItem[]): { code: PlanStructureViolation; itemId: string } | null {
  const feed = items.filter((i) => i.kind === "feed"), reels = items.filter((i) => i.kind === "reel");
  const duplicate = (list: readonly PlanStructureItem[]) => list.find((i, n) => list.findIndex((j) => j.productId === i.productId) !== n);
  const feedDuplicate = duplicate(feed);
  if (feedDuplicate) return { code: "DUPLICATE_FEED_PRODUCT", itemId: feedDuplicate.id };
  const reelDuplicate = duplicate(reels);
  if (reelDuplicate) return { code: "DUPLICATE_REEL_PRODUCT", itemId: reelDuplicate.id };
  const orphan = reels.find((r) => !feed.some((f) => f.productId === r.productId && Date.parse(f.plannedAt) < Date.parse(r.plannedAt)));
  return orphan ? { code: "REEL_WITHOUT_EARLIER_FEED_POST", itemId: orphan.id } : null;
}

// ---------------------------------------------------------------- posting times

export type TimeBasis = "TIME_RECOMMENDATION_DATA_DRIVEN" | "TIME_RECOMMENDATION_POLICY_BASED";
/** Social Agent chain links of a plan item: any non-null link means the hand-off has started. */
export interface PlanItemChainLinks {
  readonly socialContentId: string | null; readonly preparedImageId: string | null; readonly socialApprovalId: string | null;
  readonly publishIntentId: string | null; readonly publishScheduleId: string | null;
}
export const hasChainLink = (item: PlanItemChainLinks) =>
  Boolean(item.socialContentId || item.preparedImageId || item.socialApprovalId || item.publishIntentId || item.publishScheduleId);
export interface PublishedPerformance { readonly publishedAt: string; readonly reach: number }
/** Data-driven only with enough Noctella evidence: >= 12 published media with known reach and >= 3 samples in the chosen hour. */
export const MIN_MEDIA_FOR_DATA_DRIVEN = 12;
export const MIN_SAMPLES_PER_HOUR = 3;
/** Deterministic default policy (local time): weekday evenings, weekend late morning; Reel 90 min after the feed post. */
export const DEFAULT_TIME_POLICY = Object.freeze({ weekday: { hour: 19, minute: 0 }, weekend: { hour: 11, minute: 0 }, reelOffsetMinutes: 90 });

function localHour(iso: string, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hour12: false }).format(new Date(iso))) % 24;
}

/** Converts a local wall-clock time in `timeZone` to a UTC ISO instant (DST-safe via Intl offsets). */
export function zonedTimeToUtc(date: string, hour: number, minute: number, timeZone: string): string {
  const guess = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), hour, minute);
  const offsetAt = (instant: number) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(instant)).map((p) => [p.type, p.value]));
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) - instant;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first)).toISOString();
}

export function recommendPostingHours(evidence: readonly PublishedPerformance[], timeZone: string): { basis: TimeBasis; feedHour: number | null; detail: string } {
  if (evidence.length < MIN_MEDIA_FOR_DATA_DRIVEN) return { basis: "TIME_RECOMMENDATION_POLICY_BASED", feedHour: null, detail: `only ${evidence.length} published media with reach data (< ${MIN_MEDIA_FOR_DATA_DRIVEN})` };
  const byHour = new Map<number, number[]>();
  for (const e of evidence) byHour.set(localHour(e.publishedAt, timeZone), [...(byHour.get(localHour(e.publishedAt, timeZone)) ?? []), e.reach]);
  const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };
  const ranked = [...byHour.entries()].filter(([, v]) => v.length >= MIN_SAMPLES_PER_HOUR).sort((a, b) => median(b[1]) - median(a[1]) || a[0] - b[0]);
  if (!ranked.length) return { basis: "TIME_RECOMMENDATION_POLICY_BASED", feedHour: null, detail: `no hour with >= ${MIN_SAMPLES_PER_HOUR} published media` };
  return { basis: "TIME_RECOMMENDATION_DATA_DRIVEN", feedHour: ranked[0]![0], detail: `highest median reach at ${ranked[0]![0]}:00 across ${ranked[0]![1].length} media` };
}

export function planDates(startDate: string, days = PLAN_DAYS): string[] {
  return Array.from({ length: days }, (_, i) => new Date(Date.parse(`${startDate}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
}

/** Tomorrow's local calendar date. */
export function defaultStartDate(now: Date, timeZone: string): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return planDates(today, 2)[1]!;
}

export function slotFor(date: string, timeZone: string, recommendation: ReturnType<typeof recommendPostingHours>, kind: "feed" | "reel"): string {
  const weekend = [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
  const base = recommendation.feedHour !== null ? { hour: recommendation.feedHour, minute: 0 } : weekend ? DEFAULT_TIME_POLICY.weekend : DEFAULT_TIME_POLICY.weekday;
  const minutes = base.hour * 60 + base.minute + (kind === "reel" ? DEFAULT_TIME_POLICY.reelOffsetMinutes : 0);
  return zonedTimeToUtc(date, Math.floor(minutes / 60) % 24, minutes % 60, timeZone);
}

/** Time basis of an item whose planned time had passed when the owner handed the plan off. */
export const RESCHEDULED_AFTER_DELAY = "RESCHEDULED_AFTER_DELAY";
export interface ReslotItem {
  readonly id: string; readonly kind: "feed" | "reel"; readonly plannedAt: string;
  /** Already scheduled (or a schedule exists for it): never moved, its replay needs the exact time. */
  readonly locked: boolean;
  /** A Reel's source feed post: when that post is moved to or past the Reel, the Reel moves after it. */
  readonly after?: string | null;
}

export const localDateOf =(instant: string | Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));

/**
 * Re-slots unscheduled items whose planned time is not in the future (a delayed hand-off) using
 * the same slot rule as generation (slotFor). Items keep their original relative order; future and
 * locked items keep their time; no two feed posts (and no two Reels) share a local day; a moved Reel keeps its offset
 * on the day of the item before it. An unlocked Reel whose source feed post was moved to or past it
 * moves too, so a Reel never precedes its feed post. Returns only the moved items and the (possibly
 * extended) end date.
 */
export function reslotDelayedItems(
  items: readonly ReslotItem[], now: Date, timeZone: string, recommendation: ReturnType<typeof recommendPostingHours>, endDate: string,
): { plannedAt: Map<string, string>; endDate: string } {
  const nowMs = now.getTime();
  const keeps = (item: ReslotItem) => item.locked || Date.parse(item.plannedAt) > nowMs;
  const feedDays = new Set(items.filter((i) => i.kind === "feed" && keeps(i)).map((i) => localDateOf(i.plannedAt, timeZone)));
  const reelDays = new Set(items.filter((i) => i.kind === "reel" && keeps(i)).map((i) => localDateOf(i.plannedAt, timeZone)));
  const taken = (kind: ReslotItem["kind"], day: string) => (kind === "feed" ? feedDays : reelDays).has(day);
  const moved = new Map<string, string>();
  let cursor = localDateOf(now, timeZone), lastDay = endDate;
  // Stable sort: chronological, ties keep the given (item index) order.
  for (const item of [...items].sort((a, b) => Date.parse(a.plannedAt) - Date.parse(b.plannedAt))) {
    const source = item.after ? moved.get(item.after) : undefined;
    const sourceOvertook = !item.locked && source !== undefined && Date.parse(source) >= Date.parse(item.plannedAt);
    if (keeps(item) && !sourceOvertook) continue;
    let day = cursor;
    while (taken(item.kind, day) || Date.parse(slotFor(day, timeZone, recommendation, item.kind)) <= nowMs) day = planDates(day, 2)[1]!;
    moved.set(item.id, slotFor(day, timeZone, recommendation, item.kind));
    (item.kind === "feed" ? feedDays : reelDays).add(day);
    cursor = day;
    if (day > lastDay) lastDay = day;
  }
  return { plannedAt: moved, endDate: lastDay };
}

// ---------------------------------------------------------------- copy contract + edits

export const hashtagSchema = z.string().regex(/^#[\p{L}\p{N}_]{2,60}$/u, "hashtags must look like #word");
export const planItemCopySchema = z.object({
  caption: z.string().trim().min(1).max(2200),
  hashtags: z.array(hashtagSchema).length(HASHTAGS_PER_ITEM),
  hook: z.string().trim().max(80).nullable(),
  rationale: z.string().trim().min(1).max(600),
  frameTexts: z.array(z.string().trim().max(60)).max(REEL_MAX_PHOTOS).nullable(),
  finalFrameText: z.string().trim().max(60).nullable(),
}).strict();
export type PlanItemCopy = z.infer<typeof planItemCopySchema>;

export const editPlanItemSchema = z.object({
  expectedVersion: z.number().int().positive(),
  productId: z.string().min(1).optional(),
  photoIds: z.array(z.string().min(1)).min(1).max(REEL_MAX_PHOTOS).optional(),
  heroPhotoId: z.string().min(1).optional(),
  caption: z.string().trim().min(1).max(2200).optional(),
  hashtags: z.array(hashtagSchema).min(1).max(10).optional(), // Social Agent chain limit
  plannedAt: z.string().datetime().optional(),
}).strict();
export type EditPlanItemInput = z.infer<typeof editPlanItemSchema>;
