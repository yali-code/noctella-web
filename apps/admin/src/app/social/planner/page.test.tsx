// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ApiError } from "@/lib/api";
import { mediaPlannerApi, type MediaPlan, type MediaPlanItem, type MediaPlannerReadiness } from "@/lib/mediaPlanner";
import MediaPlannerPage from "./page";

const noLinks = { socialContentId: null, preparedImageId: null, approvalId: null, publishIntentId: null, publishScheduleId: null };
const item = (overrides: Partial<MediaPlanItem> = {}): MediaPlanItem => ({
  id: "i1", itemIndex: 0, contentType: "FEED_POST", postFormat: "SINGLE_IMAGE", plannedAt: "2030-10-06T08:00:00.000Z", timeBasis: "TIME_RECOMMENDATION_POLICY_BASED",
  product: { id: "p1", sku: "SKU-1", title: "Item 1", category: null }, photos: [], heroPhotoId: "ph1", caption: "c", hashtags: [], hook: null, frameTexts: null, finalFrameText: null,
  reel: null, rationale: "r", status: "PROPOSED", version: 1, socialChain: noLinks, ...overrides,
});
const plan = (status: string, items: MediaPlanItem[] = [item()]): MediaPlan => ({
  id: "plan1", startDate: "2030-10-06", endDate: "2030-10-09", timezone: "Europe/Sofia", status, generatedAt: "t", copySource: "deterministic",
  timeRecommendation: "TIME_RECOMMENDATION_POLICY_BASED", rationale: {}, approvedAt: null, items,
});
const readiness = { eligibleProductCount: 5, requiredProductCount: 5, blockers: [], ready: false, technicallyReady: true } as unknown as MediaPlannerReadiness;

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
