/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { AiEngineControls } from "@/components/shared/ai-engine-controls";
import * as aiKeys from "@/lib/ai-keys";
import { toast } from "@/components/ui/toast";

vi.mock("@/components/ui/toast", () => ({
  toast: vi.fn(),
}));

describe("AiEngineControls", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders unconfigured state with Settings gear link", () => {
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({ provider: "", model: "" });

    render(<AiEngineControls />);

    expect(screen.getByText("Not configured")).toBeDefined();
    expect(screen.queryByRole("button", { name: /ping/i })).toBeNull();
    const settingsLink = screen.getByRole("link", { name: /open ai & models settings/i });
    expect(settingsLink.getAttribute("href")).toBe("/settings/ai");
  });

  it("renders searchable model selector with DEFAULT_AI_MODELS fallback when local models are empty", async () => {
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({ provider: "google", model: "gemini-2.0-flash" });
    vi.spyOn(aiKeys, "getStoredProviderModels").mockReturnValue([]);
    vi.spyOn(aiKeys, "getActiveAiCredentials").mockReturnValue({ provider: "google", model: "gemini-2.0-flash", apiKey: "test-key", publicUrl: "" });
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ valid: true, models: ["gemini-2.0-flash", "gemini-1.5-pro"] }),
    }) as unknown as typeof fetch;

    render(<AiEngineControls />);

    expect(screen.getByText("Google Gemini")).toBeDefined();
    const modelBtn = screen.getByRole("button", { name: /select ai model/i });
    expect(modelBtn.textContent).toContain("gemini-2.0-flash");

    fireEvent.click(modelBtn);
    const searchInput = await screen.findByPlaceholderText("Search models...");
    expect(searchInput).toBeDefined();
    expect(screen.getByText("gemini-1.5-flash")).toBeDefined();
  });

  it("switches model when user selects another option from searchable dropdown", async () => {
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({ provider: "openai", model: "gpt-4o-mini" });
    vi.spyOn(aiKeys, "getStoredProviderModels").mockReturnValue(["gpt-4o-mini", "gpt-4o"]);
    const setActiveSpy = vi.spyOn(aiKeys, "setActiveAiConfig");

    render(<AiEngineControls />);

    fireEvent.click(screen.getByRole("button", { name: /select ai model/i }));
    fireEvent.click(await screen.findByRole("option", { name: "gpt-4o" }));

    expect(setActiveSpy).toHaveBeenCalledWith("openai", "gpt-4o");
    expect(toast).toHaveBeenCalledWith("Model switched to gpt-4o", "success");
  });

  it("runs live Ping via /api/ai/validate and refreshes models", async () => {
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({ provider: "9router-public", model: "cc/claude-haiku-5-5" });
    vi.spyOn(aiKeys, "get9RouterPublicConfig").mockReturnValue({
      url: "https://router.example.com",
      key: "sk-test",
      models: ["cc/claude-haiku-5-5", "cc/claude-sonnet-5-5"],
      selectedModel: "cc/claude-haiku-5-5",
    });
    vi.spyOn(aiKeys, "getActiveAiCredentials").mockReturnValue({
      provider: "9router-public",
      model: "cc/claude-haiku-5-5",
      apiKey: "sk-test",
      publicUrl: "https://router.example.com",
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        valid: true,
        models: ["cc/claude-haiku-5-5", "cc/claude-opus-5-5"],
      }),
    }) as unknown as typeof fetch;

    render(<AiEngineControls />);

    fireEvent.click(screen.getByRole("button", { name: /ping/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/ai/validate",
        expect.objectContaining({ method: "POST" }),
      );
      expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Ping OK \(\d+ms\)/), "success");
    });
  });

  it("shows error toast when Ping fails", async () => {
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({ provider: "openai", model: "gpt-4o-mini" });
    vi.spyOn(aiKeys, "getStoredProviderModels").mockReturnValue(["gpt-4o-mini", "gpt-4o"]);
    vi.spyOn(aiKeys, "getActiveAiCredentials").mockReturnValue({
      provider: "openai",
      model: "gpt-4o-mini",
      apiKey: "bad-key",
      publicUrl: "",
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ valid: false, message: "Invalid API key" }),
    }) as unknown as typeof fetch;

    render(<AiEngineControls />);

    fireEvent.click(screen.getByRole("button", { name: /ping/i }));

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith("Invalid API key", "error");
    });
  });
});
