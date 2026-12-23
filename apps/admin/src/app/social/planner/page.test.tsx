// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ApiError } from "@/lib/api";
import { mediaPlannerApi, type MediaPlan, type MediaPlanItem, type MediaPlannerReadiness } from "@/lib/mediaPlanner";
import MediaPlannerPage from "./page";

const noLinks = { socialContentId: null, preparedImageId: null, approvalId: null, publishIntentId: null, publishScheduleId: null };
const item = (overrides: Partial<MediaPlanItem> = {}): MediaPlanItem => ({
  id: "i1", itemIndex: 0, planDay: 1, reusesFeedPost: null, contentType: "FEED_POST", postFormat: "SINGLE_IMAGE", plannedAt: "2030-10-06T08:00:00.000Z", timeBasis: "TIME_RECOMMENDATION_POLICY_BASED",
  product: { id: "p1", sku: "SKU-1", title: "Item 1", category: null }, photos: [], heroPhotoId: "ph1", caption: "c", hashtags: [], hook: null, frameTexts: null, finalFrameText: null,
  reel: null, rationale: "r", status: "PROPOSED", version: 1, socialChain: noLinks, ...overrides,
});
const plan = (status: string, items: MediaPlanItem[] = [item()]): MediaPlan => ({
  id: "plan1", startDate: "2030-10-06", endDate: "2030-10-09", timezone: "Europe/Sofia", status, generatedAt: "t", copySource: "deterministic",
  timeRecommendation: "TIME_RECOMMENDATION_POLICY_BASED", rationale: {}, approvedAt: null, items,
});
const readiness = { eligibleProductCount: 10, requiredProductCount: 10, feedPostsScheduled: 0, feedPostsRequired: 10, reelsScheduled: 0, reelsRequired: 4, reelScheduled: false, reelAssetStatus: "PENDING", blockers: [], ready: false, technicallyReady: true } as unknown as MediaPlannerReadiness;

function setup(initial: MediaPlan) {
  vi.spyOn(mediaPlannerApi, "readiness").mockResolvedValue(readiness);
  vi.spyOn(mediaPlannerApi, "latest").mockResolvedValue({ plan: initial });
  render(<MediaPlannerPage />);
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Media Planner page - approval never ends silently", () => {
  it("Approve plan immediately hands off to the Social Agent", async () => {
    setup(plan("READY_FOR_REVIEW"));
    const approve = vi.spyOn(mediaPlannerApi, "approve").mockResolvedValue(plan("APPROVED"));
    const schedule = vi.spyOn(mediaPlannerApi, "schedule").mockResolvedValue(plan("SCHEDULED", [item({ status: "SCHEDULED", socialChain: { ...noLinks, publishScheduleId: "s1" } })]));
    fireEvent.click(await screen.findByRole("button", { name: "Approve plan" }));
    await waitFor(() => expect(schedule).toHaveBeenCalledWith("plan1"));
    expect(approve).toHaveBeenCalledWith("plan1");
    expect(approve.mock.invocationCallOrder[0]!).toBeLessThan(schedule.mock.invocationCallOrder[0]!);
    expect(await screen.findByText("SCHEDULED", { selector: "strong" })).toBeInTheDocument();
    expect(screen.queryByText(/Approved but NOT scheduled/)).not.toBeInTheDocument();
  });

  it("a failed hand-off after approval shows the error, the warning and keeps the hand-off button", async () => {
    setup(plan("READY_FOR_REVIEW"));
    vi.spyOn(mediaPlannerApi, "approve").mockResolvedValue(plan("APPROVED"));
    const schedule = vi.spyOn(mediaPlannerApi, "schedule").mockRejectedValue(new ApiError("Requested publication time must be in the future", 400));
    fireEvent.click(await screen.findByRole("button", { name: "Approve plan" }));
    expect(await screen.findByText(/Hand-off to the Social Agent failed: Requested publication time must be in the future/)).toBeInTheDocument();
    expect(screen.getByText("Approved but NOT scheduled — nothing will be published until hand-off succeeds.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hand off to Social Agent (schedule)" })).toBeEnabled();
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it("offers Withdraw plan only for an approved plan with no Social Agent links", async () => {
    setup(plan("APPROVED"));
    const reject = vi.spyOn(mediaPlannerApi, "reject").mockResolvedValue(plan("REJECTED"));
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw plan" }));
    await waitFor(() => expect(reject).toHaveBeenCalledWith("plan1"));
    cleanup();
    setup(plan("APPROVED", [item({ socialChain: { ...noLinks, socialContentId: "c1" } })]));
    expect(await screen.findByRole("button", { name: "Hand off to Social Agent (schedule)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Withdraw plan" })).not.toBeInTheDocument();
  });
});

describe("Media Planner page - 14-day plan", () => {
  const feedDays = [1, 2, 3, 5, 6, 8, 9, 10, 12, 13], reelDays = [4, 7, 11, 14];
  const at = (day: number, reel: boolean) => new Date(Date.UTC(2030, 9, 5 + day, reel ? 17 : 16)).toISOString();
  const feedItems = feedDays.map((day, i) => item({ id: `f${i}`, itemIndex: day - 1, planDay: day, plannedAt: at(day, false), product: { id: `p${i}`, sku: `SKU-${i}`, title: `Item ${i}`, category: null } }));
  const reelItems = reelDays.map((day, k) => item({
    id: `r${k}`, itemIndex: day - 1, planDay: day, contentType: "REEL", postFormat: "REEL", plannedAt: at(day, true), product: feedItems[k * 2]!.product,
    reel: { status: k < 3 ? "RENDERED" : "PENDING", previewPath: null }, reusesFeedPost: { itemId: feedItems[k * 2]!.id, planDay: feedItems[k * 2]!.planDay, plannedAt: feedItems[k * 2]!.plannedAt, sku: `SKU-${k * 2}` },
  }));
  const fourteen = [...feedItems, ...reelItems].sort((a, b) => a.itemIndex - b.itemIndex);

  it("renders all 14 items, the x/10 + y/4 scheduled counts, and which feed post each Reel reuses", async () => {
    setup(plan("READY_FOR_REVIEW", fourteen));
    expect(await screen.findByRole("heading", { name: "Media Planner · 14-day Instagram plan" })).toBeInTheDocument();
    expect(screen.getByText(/Scheduled: 0\/10 feed posts · 0\/4 Reels/)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(14);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent?.match(/^Day (\d+) · (Reel|Feed)/)?.slice(1).join(" "))).toEqual(
      Array.from({ length: 14 }, (_, i) => `${i + 1} ${reelDays.includes(i + 1) ? "Reel" : "Feed"}`));
    expect(screen.getByText("Reuses the feed post of day 1 · SKU-0")).toBeInTheDocument();
    expect(screen.getByText("Reuses the feed post of day 9 · SKU-6")).toBeInTheDocument();
    // 3 of 4 Reels rendered: approval stays disabled.
    expect(screen.getByRole("button", { name: "Approve plan" })).toBeDisabled();
    expect(screen.getByText(/render each Reel \(3\/4 rendered\)/)).toBeInTheDocument();
    // A Reel's product can only be one of the plan's earlier feed products.
    const pickers = screen.getAllByRole("combobox");
    expect(pickers).toHaveLength(4); // one per Reel; feed posts keep the product field
    const day4Picker = pickers[0]!;
    expect([...day4Picker.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Day 1 · SKU-0", "Day 2 · SKU-1", "Day 3 · SKU-2"]);
  });
});
