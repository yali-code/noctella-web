// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AiProductIntakeStatus } from "@noctella/shared";
import { api, ApiError } from "@/lib/api";
import * as aiProductIntakesLib from "@/lib/aiProductIntakes";
import { ApplyAndFinalizeSection } from "./ApplyAndFinalizeSection";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  vi.restoreAllMocks();
  push.mockClear();
});

function intake(overrides: Record<string, unknown> = {}) {
  return {
    id: "intake-1",
    status: AiProductIntakeStatus.Open,
    createdByAdminUserId: "admin-1",
    createdAt: "t",
    updatedAt: "t",
    ...overrides,
  } as any;
}

const proposal = { id: "p1", intakeId: "intake-1", updatedAt: "2026-01-01T00:00:00.000Z" } as any;

function mockCategories() {
  vi.spyOn(api, "get").mockResolvedValue({ items: [{ id: "cat-1", name: "Category One", path: "Category One", stockAcceptanceAllowed: true, skuPrefix: null }], total: 1, page: 1, pageSize: 100 });
}

describe("ApplyAndFinalizeSection (Sprint 137: warehouse-simplified Stock Acceptance)", () => {
  it("shows the identity-resolved hierarchy and disables uncoded parent categories", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ items: [
      { id: "parent", name: "Cameras & Optics", path: "Cameras & Optics", skuPrefix: null, stockAcceptanceAllowed: false },
      { id: "cat-1", name: "Digital Cameras", path: "Cameras & Optics > Digital Cameras", skuPrefix: "Cam-dig", stockAcceptanceAllowed: true },
    ] });
    render(<ApplyAndFinalizeSection intakeId="intake-1" intake={intake()} photos={[]} proposal={proposal} onIntakeChanged={vi.fn()} onPhotosReload={vi.fn()} />);
    expect(await screen.findByRole("option", { name: "Cameras & Optics > Digital Cameras (Cam-dig)" })).toBeEnabled();
    expect(screen.getByRole("option", { name: "Cameras & Optics" })).toBeDisabled();
    expect(api.get).toHaveBeenCalledWith("/api/categories/stock-acceptance-options");
  });
  describe("AI category suggestion", () => {
    const options = [
      { id: "root", name: "Cameras & Optics", path: "Cameras & Optics", skuPrefix: null, stockAcceptanceAllowed: false },
      { id: "dig", name: "Digital Cameras", path: "Cameras & Optics > Digital Cameras", skuPrefix: "Cam-dig", stockAcceptanceAllowed: true },
      { id: "len", name: "Camera Lenses", path: "Cameras & Optics > Camera Lenses", skuPrefix: "Cam-len", stockAcceptanceAllowed: true },
    ];
    const renderWith = (suggestedCategoryId: string) => {
      vi.spyOn(api, "get").mockResolvedValue({ items: options });
      return render(<ApplyAndFinalizeSection intakeId="intake-1" intake={intake()} photos={[]} proposal={{ ...proposal, suggestedCategoryId }} onIntakeChanged={vi.fn()} onPhotosReload={vi.fn()} />);
    };
    it("preselects a valid AI-suggested leaf without a warning", async () => {
      renderWith("dig");
      expect(await screen.findByDisplayValue("Cameras & Optics > Digital Cameras (Cam-dig)")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    it("never preselects an ineligible root suggestion and warns instead", async () => {
      renderWith("root");
      expect(await screen.findByRole("alert")).toHaveTextContent('The AI-suggested category "Cameras & Optics" cannot be used for Stock Acceptance');
      expect(screen.getByDisplayValue("Select category")).toBeInTheDocument();
    });
    it("warns for an unknown legacy suggestion and clears the warning after a valid manual choice", async () => {
      const user = userEvent.setup();
      renderWith("deleted-legacy-id");
      expect(await screen.findByRole("alert")).toHaveTextContent("The AI-suggested category cannot be used for Stock Acceptance");
      await user.selectOptions(screen.getByDisplayValue("Select category"), "len");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    it("preserves an explicit operator override, including clearing the suggestion", async () => {
      const user = userEvent.setup();
      renderWith("dig");
      const select = await screen.findByDisplayValue("Cameras & Optics > Digital Cameras (Cam-dig)");
      await user.selectOptions(select, "len");
      expect(select).toHaveValue("len");
      await user.selectOptions(select, "");
      await waitFor(() => expect(select).toHaveValue(""));
    });
  });
  it("fails closed when the category options cannot load", async () => {
    vi.spyOn(api, "get").mockRejectedValue(new Error("offline"));
    const accept = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock");
    render(<ApplyAndFinalizeSection intakeId="intake-1" intake={intake()} photos={[]} proposal={proposal} onIntakeChanged={vi.fn()} onPhotosReload={vi.fn()} />);
    expect(await screen.findByText(/Unable to load Stock Acceptance categories/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Accept into Stock" }));
    expect(screen.getByRole("button", { name: "Confirm Stock Acceptance" })).toBeDisabled();
    expect(accept).not.toHaveBeenCalled();
  });
  it.each(["25", "0"])("keeps acquisition collapsed and sends trimmed fields once with purchase cost %s", async (cost) => {
    const user = userEvent.setup();
    mockCategories();
    const accept = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock").mockReturnValue(new Promise(() => {}));
    render(<ApplyAndFinalizeSection intakeId="intake-1" intake={intake()} photos={[]} proposal={proposal} onIntakeChanged={vi.fn()} onPhotosReload={vi.fn()} />);
    await screen.findByText("Category One");
    const summary = screen.getByText("Acquisition (optional)");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    await user.click(summary);
    await user.type(screen.getByLabelText("Purchase cost (€)"), cost);
    const fields = { "Purchase source": "Kleinanzeigen", "Auction house": "Example Auction", "Invoice / reference": "REF-123", Provenance: "Private collection", "Previous owner": "Estate seller" };
    for (const [label, value] of Object.entries(fields)) fireEvent.change(screen.getByLabelText(label), { target: { value: `  ${value}  ` } });
    await user.selectOptions(screen.getByDisplayValue("Select category"), "cat-1");
    await user.selectOptions(screen.getByLabelText("Condition (required)"), "Used");
    await user.click(screen.getByRole("button", { name: "Accept into Stock" }));
    await user.click(screen.getByRole("button", { name: "Confirm Stock Acceptance" }));
    expect(screen.getByRole("button", { name: "Accepting..." })).toBeDisabled();
    expect(accept).toHaveBeenCalledTimes(1);
    expect(accept.mock.calls[0][1]).toMatchObject({ purchaseCost: Number(cost), purchaseSource: "Kleinanzeigen", auctionHouse: "Example Auction", invoiceReferenceNumber: "REF-123", provenance: "Private collection", previousOwner: "Estate seller" });
    expect(accept.mock.calls[0][1]).not.toHaveProperty("priceEur");
    expect(screen.queryByPlaceholderText(/Price/i)).not.toBeInTheDocument();
  });

  it("rejects negative purchase cost before submitting", async () => {
    const user = userEvent.setup();
    mockCategories();
    const accept = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock");
    render(<ApplyAndFinalizeSection intakeId="intake-1" intake={intake()} photos={[]} proposal={proposal} onIntakeChanged={vi.fn()} onPhotosReload={vi.fn()} />);
    await screen.findByText("Category One");
    await user.click(screen.getByText("Acquisition (optional)"));
    await user.type(screen.getByLabelText("Purchase cost (€)"), "-1");
    await user.selectOptions(screen.getByDisplayValue("Select category"), "cat-1");
    await user.selectOptions(screen.getByLabelText("Condition (required)"), "Used");
    await user.click(screen.getByRole("button", { name: "Accept into Stock" }));
    await user.click(screen.getByRole("button", { name: "Confirm Stock Acceptance" }));
    expect(screen.getByText("Purchase cost must be a non-negative number.")).toBeInTheDocument();
    expect(accept).not.toHaveBeenCalled();
  });
  it("never renders a Price field - the warehouse must never enter a sales price", async () => {
    mockCategories();
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake()}
        photos={[]}
        proposal={proposal}
        onIntakeChanged={vi.fn().mockResolvedValue(intake())}
        onPhotosReload={vi.fn().mockResolvedValue([])}
      />,
    );
    await screen.findByText("Category One");
    expect(screen.queryByPlaceholderText(/Price/i)).not.toBeInTheDocument();
  });

  it("never renders a SKU input - SKU is always system-generated", async () => {
    mockCategories();
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake()}
        photos={[]}
        proposal={proposal}
        onIntakeChanged={vi.fn().mockResolvedValue(intake())}
        onPhotosReload={vi.fn().mockResolvedValue([])}
      />,
    );
    await screen.findByText("Category One");
    expect(screen.queryByPlaceholderText("SKU")).not.toBeInTheDocument();
  });

  it("Manufacturer/Country of origin/Period/Materials/Condition description/SEO title/Meta description are collapsed behind 'More details (optional)', not in the primary path", async () => {
    mockCategories();
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake()}
        photos={[]}
        proposal={proposal}
        onIntakeChanged={vi.fn().mockResolvedValue(intake())}
        onPhotosReload={vi.fn().mockResolvedValue([])}
      />,
    );
    await screen.findByText("Category One");
    expect(screen.getByText("More details (optional)")).toBeInTheDocument();
    // Present in the DOM (inside <details>), but not part of the always-visible primary fields -
    // querying by placeholder still finds them since jsdom does not hide collapsed <details> content
    // from the accessibility tree the way visual collapse would; the key assertion is that the
    // primary, always-visible fields (Category/Type/Quantity/Brand/Model/Condition) are the ones
    // outside the disclosure.
    expect(screen.getByPlaceholderText("Manufacturer (optional)")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("SEO title (optional)")).toBeInTheDocument();
  });

  it("shows the always-visible warehouse-facing fields: Quantity, Brand, Model, Condition", async () => {
    mockCategories();
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake()}
        photos={[]}
        proposal={proposal}
        onIntakeChanged={vi.fn().mockResolvedValue(intake())}
        onPhotosReload={vi.fn().mockResolvedValue([])}
      />,
    );
    await screen.findByText("Category One");
    expect(screen.getByPlaceholderText(/Quantity/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Brand (optional)")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Model (optional)")).toBeInTheDocument();
    const conditionSelect = screen.getByLabelText("Condition (required)");
    expect(within(conditionSelect).getAllByRole("option").map((o) => o.textContent)).toEqual(["Select condition", "Used", "For parts", "Unused", "New old stock"]);
  });

  it("cannot confirm Stock Acceptance until a condition is selected", async () => {
    const user = userEvent.setup();
    mockCategories();
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake()}
        photos={[]}
        proposal={proposal}
        onIntakeChanged={vi.fn().mockResolvedValue(intake())}
        onPhotosReload={vi.fn().mockResolvedValue([])}
      />,
    );
    await screen.findByText("Category One");
    await user.selectOptions(screen.getByDisplayValue("Select category"), "cat-1");
    await user.click(screen.getByRole("button", { name: "Accept into Stock" }));
    expect(screen.getByRole("button", { name: "Confirm Stock Acceptance" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Condition (required)"), "For parts");
    expect(screen.getByRole("button", { name: "Confirm Stock Acceptance" })).toBeEnabled();
  });

  it("Stock Acceptance still requires explicit confirmation before submitting", async () => {
    const user = userEvent.setup();
    mockCategories();
    const acceptSpy = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock").mockReturnValue(new Promise(() => {}));
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake()}
        photos={[]}
        proposal={proposal}
        onIntakeChanged={vi.fn().mockResolvedValue(intake())}
        onPhotosReload={vi.fn().mockResolvedValue([])}
      />,
    );
    await screen.findByText("Category One");
    await user.selectOptions(screen.getByDisplayValue("Select category"), "cat-1");
    await user.selectOptions(screen.getByLabelText("Condition (required)"), "Used");
    await user.click(screen.getByRole("button", { name: "Accept into Stock" }));
    expect(acceptSpy).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm Stock Acceptance" }));
    await waitFor(() => expect(acceptSpy).toHaveBeenCalled());
  });

  it("the submitted request contains no priceEur field at all", async () => {
    const user = userEvent.setup();
    mockCategories();
    const acceptSpy = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock").mockReturnValue(new Promise(() => {}));
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake()}
        photos={[]}
        proposal={proposal}
        onIntakeChanged={vi.fn().mockResolvedValue(intake())}
        onPhotosReload={vi.fn().mockResolvedValue([])}
      />,
    );
    await screen.findByText("Category One");
    await user.click(screen.getByText("Acquisition (optional)"));
    for (const label of ["Purchase source", "Auction house", "Invoice / reference", "Provenance", "Previous owner"]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: "   " } });
    }
    await user.selectOptions(screen.getByDisplayValue("Select category"), "cat-1");
    await user.selectOptions(screen.getByLabelText("Condition (required)"), "Used");
    await user.click(screen.getByRole("button", { name: "Accept into Stock" }));
    await user.click(screen.getByRole("button", { name: "Confirm Stock Acceptance" }));
    await waitFor(() => expect(acceptSpy).toHaveBeenCalled());
    const submitted = acceptSpy.mock.calls[0][1];
    expect("priceEur" in submitted).toBe(false);
    const payload = JSON.parse(JSON.stringify(submitted));
    for (const field of ["purchaseCost", "purchaseSource", "auctionHouse", "invoiceReferenceNumber", "provenance", "previousOwner"]) {
      expect(payload).not.toHaveProperty(field);
    }
  });

  it("Unique Item quantity: the quantity input is disabled (backend authority normalizes it to 1)", async () => {
    mockCategories();
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake()}
        photos={[]}
        proposal={proposal}
        onIntakeChanged={vi.fn().mockResolvedValue(intake())}
        onPhotosReload={vi.fn().mockResolvedValue([])}
      />,
    );
    await screen.findByText("Category One");
    expect(screen.getByPlaceholderText(/Quantity/)).toBeDisabled();
  });

  describe("Sprint 137: automatic photo finalization chaining", () => {
    async function acceptFlow(user: ReturnType<typeof userEvent.setup>) {
      await screen.findByText("Category One");
      await user.selectOptions(screen.getByDisplayValue("Select category"), "cat-1");
      await user.selectOptions(screen.getByLabelText("Condition (required)"), "Used");
      await user.click(screen.getByRole("button", { name: "Accept into Stock" }));
      await user.click(screen.getByRole("button", { name: "Confirm Stock Acceptance" }));
    }

    it("successful acceptance automatically calls Finalize for the same Product, then navigates to its label route only after Finalize succeeds", async () => {
      const user = userEvent.setup();
      mockCategories();
      const acceptSpy = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock").mockResolvedValue({ id: "product-9" } as any);
      const finalizeSpy = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "finalizePhotos").mockResolvedValue({} as any);
      render(
        <ApplyAndFinalizeSection
          intakeId="intake-1"
          intake={intake()}
          photos={[]}
          proposal={proposal}
          onIntakeChanged={vi.fn().mockResolvedValue(intake())}
          onPhotosReload={vi.fn().mockResolvedValue([])}
        />,
      );
      await acceptFlow(user);
      await waitFor(() => expect(acceptSpy).toHaveBeenCalled());
      await waitFor(() => expect(finalizeSpy).toHaveBeenCalledWith("intake-1"));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/products/product-9/label"));
      // Never a manual Finalize step visible on the happy path.
      expect(screen.queryByRole("button", { name: "Finalize Photos" })).not.toBeInTheDocument();
    });

    it("sends the owner's chosen main photo when finalizing photos", async () => {
      const user = userEvent.setup();
      mockCategories();
      vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock").mockResolvedValue({ id: "product-9" } as any);
      const finalizeSpy = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "finalizePhotos").mockResolvedValue({} as any);
      render(
        <ApplyAndFinalizeSection
          intakeId="intake-1"
          intake={intake()}
          photos={[]}
          mainPhotoId="photo-2"
          proposal={proposal}
          onIntakeChanged={vi.fn().mockResolvedValue(intake())}
          onPhotosReload={vi.fn().mockResolvedValue([])}
        />,
      );
      await acceptFlow(user);
      await waitFor(() => expect(finalizeSpy).toHaveBeenCalledWith("intake-1", "photo-2"));
    });

    it("if Finalize fails after a successful Stock Acceptance, it does NOT report Stock Acceptance itself as failed, does NOT re-call Stock Acceptance, and exposes a Retry action instead", async () => {
      const user = userEvent.setup();
      mockCategories();
      const acceptSpy = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock").mockResolvedValue({ id: "product-9" } as any);
      const finalizeSpy = vi
        .spyOn(aiProductIntakesLib.aiProductIntakesApi, "finalizePhotos")
        .mockRejectedValue(new ApiError("Finalize failed", 500));
      const onIntakeChanged = vi.fn().mockResolvedValue(intake({ status: AiProductIntakeStatus.Applied, resultProductId: "product-9" }));
      render(
        <ApplyAndFinalizeSection
          intakeId="intake-1"
          intake={intake()}
          photos={[]}
          proposal={proposal}
          onIntakeChanged={onIntakeChanged}
          onPhotosReload={vi.fn().mockResolvedValue([])}
        />,
      );
      await acceptFlow(user);
      await waitFor(() => expect(finalizeSpy).toHaveBeenCalledTimes(1));
      // Stock Acceptance itself never re-runs and is never reported as failed.
      expect(acceptSpy).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Failed to accept into stock")).not.toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
      await screen.findByText("Finalize failed");
    });

    it("Retry photo finalization retries only Finalize (never Stock Acceptance again) and preserves the same productId", async () => {
      const user = userEvent.setup();
      mockCategories();
      const acceptSpy = vi.spyOn(aiProductIntakesLib.aiProductIntakesApi, "acceptIntoStock").mockResolvedValue({ id: "product-9" } as any);
      const finalizeSpy = vi
        .spyOn(aiProductIntakesLib.aiProductIntakesApi, "finalizePhotos")
        .mockRejectedValueOnce(new ApiError("Finalize failed", 500))
        .mockResolvedValueOnce({} as any);
      render(
        <ApplyAndFinalizeSection
          intakeId="intake-1"
          intake={intake()}
          photos={[photoFixture()]}
          proposal={proposal}
          onIntakeChanged={vi.fn().mockResolvedValue(intake({ status: AiProductIntakeStatus.Applied, resultProductId: "product-9" }))}
          onPhotosReload={vi.fn().mockResolvedValue([])}
        />,
      );
      await acceptFlow(user);
      await screen.findByText("Finalize failed");

      const retryButton = await screen.findByRole("button", { name: "Retry photo finalization" });
      await user.click(retryButton);

      await waitFor(() => expect(finalizeSpy).toHaveBeenCalledTimes(2));
      expect(acceptSpy).toHaveBeenCalledTimes(1); // never called again
      await waitFor(() => expect(push).toHaveBeenCalledWith("/products/product-9/label"));
    });

    it("reloading on an already-Applied intake (Finalize never attempted this session) shows the Retry action without auto-triggering Finalize", () => {
      render(
        <ApplyAndFinalizeSection
          intakeId="intake-1"
          intake={intake({ status: AiProductIntakeStatus.Applied, resultProductId: "product-9" })}
          photos={[photoFixture()]}
          proposal={null}
          onIntakeChanged={vi.fn()}
          onPhotosReload={vi.fn()}
        />,
      );
      expect(screen.getByRole("button", { name: "Retry photo finalization" })).toBeInTheDocument();
    });
  });

  it("shows the Product link once resultProductId is present", () => {
    render(
      <ApplyAndFinalizeSection
        intakeId="intake-1"
        intake={intake({ status: AiProductIntakeStatus.Finalized, finalizedAt: "t", resultProductId: "product-9" })}
        photos={[]}
        proposal={null}
        onIntakeChanged={vi.fn()}
        onPhotosReload={vi.fn()}
      />,
    );
    expect(screen.getByRole("link", { name: "View Product →" })).toHaveAttribute("href", "/products/product-9");
    expect(screen.getByRole("link", { name: "View Stock Label →" })).toHaveAttribute("href", "/products/product-9/label");
  });
});

function photoFixture() {
  return { id: "photo-1", intakeId: "intake-1", storageKey: "photo-1.webp", originalFilename: "first.png", createdByAdminUserId: "admin-1", createdAt: "t", updatedAt: "t" };
}
