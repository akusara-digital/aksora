/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WorkLogDescriptionField } from "@/components/work-logs/work-log-description-field";

const mockToast = vi.fn();
const mockIsAiConfigured = vi.fn();
const mockGetActiveAiCredentials = vi.fn();

vi.mock("@phosphor-icons/react", () => ({
  Sparkle: (props: Record<string, unknown>) => <svg data-testid="icon-sparkle" {...props} />,
  GearSix: (props: Record<string, unknown>) => <svg {...props} />,
  ArrowRight: (props: Record<string, unknown>) => <svg {...props} />,
  ShieldCheck: (props: Record<string, unknown>) => <svg {...props} />,
  X: (props: Record<string, unknown>) => <svg {...props} />,
}));

vi.mock("@/components/ui/toast", () => ({
  toast: (...args: unknown[]) => mockToast(...args),
}));

vi.mock("@/lib/ai-keys", () => ({
  isAiConfigured: () => mockIsAiConfigured(),
  getActiveAiCredentials: () => mockGetActiveAiCredentials(),
}));

vi.mock("@/components/shared/ai-unconfigured-modal", () => ({
  AiUnconfiguredModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="ai-unconfigured-modal">AI Not Configured</div> : null,
}));

describe("WorkLogDescriptionField", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAiConfigured.mockReturnValue(true);
    mockGetActiveAiCredentials.mockReturnValue({
      provider: "google",
      model: "gemini-2.0-flash",
      apiKey: "test-key",
      publicUrl: "",
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders textarea and AI Polish CTA button", () => {
    render(<WorkLogDescriptionField name="description" initialValue="Testing for VanApp Redesign UI" />);

    expect(screen.getByDisplayValue("Testing for VanApp Redesign UI")).toBeDefined();
    expect(screen.getByRole("button", { name: /Polish description with AI/i })).toBeDefined();
  });

  it("opens AiUnconfiguredModal when AI provider is not configured", () => {
    mockIsAiConfigured.mockReturnValue(false);
    render(<WorkLogDescriptionField name="description" initialValue="Testing for VanApp Redesign UI" />);

    fireEvent.click(screen.getByRole("button", { name: /Polish description with AI/i }));

    expect(screen.getByTestId("ai-unconfigured-modal")).toBeDefined();
  });

  it("warns user if description is empty when clicking AI Polish", () => {
    render(<WorkLogDescriptionField name="description" initialValue="" />);

    fireEvent.click(screen.getByRole("button", { name: /Polish description with AI/i }));

    expect(mockToast).toHaveBeenCalledWith(
      "Enter a brief description first to polish with AI.",
      "warning",
    );
  });

  it("calls /api/ai/polish-work-log and replaces description with polished text", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            text: "Conducted UI testing for the VanApp redesign.",
            provider: "google",
            model: "gemini-2.0-flash",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <form>
        <input name="category" defaultValue="Testing" />
        <input name="project" defaultValue="VANAPP" />
        <WorkLogDescriptionField name="description" initialValue="Testing for VanApp Redesign UI" />
      </form>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Polish description with AI/i }));

    await waitFor(() => {
      expect(screen.getByDisplayValue("Conducted UI testing for the VanApp redesign.")).toBeDefined();
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/ai/polish-work-log",
      expect.objectContaining({ method: "POST" }),
    );
    expect(mockToast).toHaveBeenCalledWith("Description polished with AI (Ctrl+Z to undo)", "success");
  });
});
