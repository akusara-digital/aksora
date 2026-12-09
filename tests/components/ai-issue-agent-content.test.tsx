/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { AiIssueAgentContent } from "@/components/bugs/ai-issue-agent-content";
import * as aiKeys from "@/lib/ai-keys";
import { saveAiSession, clearAiSession } from "@/lib/ai-session-cache";
import * as toastModule from "@/components/ui/toast";

describe("AiIssueAgentContent", () => {
  afterEach(() => {
    clearAiSession("bug");
    cleanup();
    vi.restoreAllMocks();
  });

  const defaultProps = {
    defaultProject: "VanApp",
    selectedProject: "VanApp",
    onSwitchToManual: vi.fn(),
    onCancel: vi.fn(),
  };

  it("renders without Auto-Create Bug button and displays Structure & Review as primary action", () => {
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({
      provider: "google",
      model: "gemini-2.0-flash",
    });

    render(<AiIssueAgentContent {...defaultProps} />);

    // Auto-Create Bug button must NOT exist
    expect(screen.queryByRole("button", { name: /auto-create bug/i })).toBeNull();

    // Structure & Review button must exist
    const structureBtn = screen.getByRole("button", { name: /structure & review/i });
    expect(structureBtn).toBeDefined();

    // AI Engine indicator should display Google Gemini
    expect(screen.getByText(/google gemini/i)).toBeDefined();
  });

  it("handles Structure & Review and preserves BugSnap URL into evidence", async () => {
    vi.spyOn(aiKeys, "isAiConfigured").mockReturnValue(true);
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({
      provider: "google",
      model: "gemini-2.0-flash",
    });
    vi.spyOn(aiKeys, "getActiveAiCredentials").mockReturnValue({
      provider: "google",
      model: "gemini-2.0-flash",
      apiKey: "test-key",
    });

    const mockResponseTicket = {
      title: "[Brainstorming] - Judul belum membuat detail singkat",
      module: "Brainstorming",
      bugType: "Functional",
      project: "VanApp",
      severity: "high",
      priority: "P1",
      stepsToReproduce: "1. Buka Prompt Lab\n2. Klik Brainstorming",
      expectedResult: "Judul tergenerate otomatis",
      actualResult: "Judul belum membuat detail singkat",
      evidence: "",
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          ticket: mockResponseTicket,
        },
      }),
    });

    const handleSwitchToManual = vi.fn();
    render(<AiIssueAgentContent {...defaultProps} onSwitchToManual={handleSwitchToManual} />);

    const textarea = screen.getByPlaceholderText(/describe the defect/i);
    const inputContent =
      "https://bugsnap.akusaraproject.my.id/v/4028ab27-4282-4c36-8229-082cfffca9b9\n\nuntuk judul/title brainstorming belum membuat detail singkat untuk generate judul sesuai sesi awal user di prompt lab";

    fireEvent.change(textarea, { target: { value: inputContent } });

    const structureBtn = screen.getByRole("button", { name: /structure & review/i });
    fireEvent.click(structureBtn);

    await waitFor(() => {
      expect(handleSwitchToManual).toHaveBeenCalledTimes(1);
    });

    const receivedDraft = handleSwitchToManual.mock.calls[0][0];
    expect(receivedDraft.title).toBe("[Brainstorming] - Judul belum membuat detail singkat");
    expect(receivedDraft.module).toBe("Brainstorming");
    expect(receivedDraft.evidence).toBe("https://bugsnap.akusaraproject.my.id/v/4028ab27-4282-4c36-8229-082cfffca9b9");
  });

  it("links to /settings/ai when AI is not configured and closes modal on click", () => {
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({
      provider: "",
      model: "",
    });

    const handleCancel = vi.fn();
    render(<AiIssueAgentContent {...defaultProps} onCancel={handleCancel} />);

    const link = screen.getByRole("link", { name: /not configured \(settings\)/i });
    expect(link).toBeDefined();
    expect(link.getAttribute("href")).toBe("/settings/ai");

    fireEvent.click(link);
    expect(handleCancel).toHaveBeenCalledTimes(1);
  });

  it("preserves both attached screenshot and external URL in evidence as JSON array", async () => {
    vi.spyOn(aiKeys, "isAiConfigured").mockReturnValue(true);
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({
      provider: "google",
      model: "gemini-2.0-flash",
    });
    vi.spyOn(aiKeys, "getActiveAiCredentials").mockReturnValue({
      provider: "google",
      model: "gemini-2.0-flash",
      apiKey: "test-key",
    });

    const screenshotDataUrl = "data:image/webp;base64,TESTIMG";
    const driveUrl = "https://drive.google.com/file/d/1UluR4SaXWwq4BVGbxaSJo70sgzR3XP_E/view?usp=drive_link";
    saveAiSession("bug", { imageBase64: screenshotDataUrl });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          ticket: {
            title: "[Image Studio] - Tambahkan breadcrumbs dan ubah CTA Back to edit image",
            module: "Image Studio",
            bugType: "UI/UX",
            workType: "Improvement",
            project: "VanApp",
            severity: "medium",
            priority: "P2",
            stepsToReproduce: "Tambahkan breadcrumbs pada detail edit.",
            expectedResult: "CTA berlabel Back to edit image.",
            actualResult: "CTA saat ini berlabel Back to studio.",
            evidence: "Attached screenshot",
          },
        },
      }),
    });

    const handleSwitchToManual = vi.fn();
    render(<AiIssueAgentContent {...defaultProps} onSwitchToManual={handleSwitchToManual} />);

    const textarea = screen.getByPlaceholderText(/describe the defect/i);
    fireEvent.change(textarea, {
      target: {
        value: `${driveUrl}\n\ntambhkan untuk breadcrumbs untuk detail edit dan untuk cta seharusnya jadi Back to edit image`,
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /structure & review/i }));

    await waitFor(() => {
      expect(handleSwitchToManual).toHaveBeenCalledTimes(1);
    });

    const receivedDraft = handleSwitchToManual.mock.calls[0][0];
    expect(JSON.parse(receivedDraft.evidence)).toEqual([driveUrl, screenshotDataUrl]);
  });

  it("shows a persistent warning toast listing matching duplicate tickets", async () => {
    vi.spyOn(aiKeys, "isAiConfigured").mockReturnValue(true);
    vi.spyOn(aiKeys, "getActiveAiConfig").mockReturnValue({
      provider: "google",
      model: "gemini-2.0-flash",
    });
    vi.spyOn(aiKeys, "getActiveAiCredentials").mockReturnValue({
      provider: "google",
      model: "gemini-2.0-flash",
      apiKey: "test-key",
    });
    const toastSpy = vi.spyOn(toastModule, "toast");

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          ticket: {
            title: "[Image Studio] - Hapus tombol CTA History",
            module: "Image Studio",
            bugType: "UI/UX",
            workType: "Improvement",
            project: "VanApp",
            severity: "low",
            priority: "P3",
            stepsToReproduce: "Tombol History masih tampil di Image Studio.",
            expectedResult: "Tombol History tidak ditampilkan.",
            actualResult: "Tombol History masih tampil.",
          },
          duplicateWarnings: [
            {
              id: 42,
              externalTicket: "BUG-204",
              title: "[Image Studio] - Hapus CTA History",
              status: "open",
              similarity: 80,
            },
          ],
        },
      }),
    });

    const handleSwitchToManual = vi.fn();
    render(<AiIssueAgentContent {...defaultProps} onSwitchToManual={handleSwitchToManual} />);

    fireEvent.change(screen.getByPlaceholderText(/describe the defect/i), {
      target: { value: "hapus tombol cta history di image studio" },
    });
    fireEvent.click(screen.getByRole("button", { name: /structure & review/i }));

    await waitFor(() => {
      expect(handleSwitchToManual).toHaveBeenCalledTimes(1);
    });

    expect(toastSpy).toHaveBeenCalledWith(
      expect.stringContaining("BUG-204 [Image Studio] - Hapus CTA History [open] (80%)"),
      "warning",
      { persist: true },
    );
  });
});
