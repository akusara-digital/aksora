import { describe, it, expect, vi } from "vitest";
import { actionIssueAgent, resolveWorkType, sanitizeIssueDescription } from "@/lib/ai-issue-agent";
import * as aiService from "@/lib/ai-service";

describe("actionIssueAgent", () => {
  it("fast-bypasses bare greetings without calling LLM", async () => {
    const callLLMSpy = vi.spyOn(aiService, "callLLM");
    const res = await actionIssueAgent(
      { prompt: "halo", project: "E-Commerce" },
      { provider: "google", model: "gemini-2.0-flash", apiKey: "test" }
    );
    expect(res.hasTicketData).toBe(false);
    expect(res.ticket).toBeNull();
    expect(res.assistantReply).toContain("Halo!");
    expect(callLLMSpy).not.toHaveBeenCalled();
    callLLMSpy.mockRestore();
  });

  it("handles valid bug report from LLM response correctly", async () => {
    const mockLlmResponse = {
      content: JSON.stringify({
        has_ticket_data: true,
        chat_title: "Checkout QRIS Issue",
        assistant_reply: "I drafted the bug report for Checkout.",
        project: "E-Commerce",
        module: "Checkout",
        bugType: "Functional",
        title: "[Checkout] - Tombol Bayar Sekarang tidak merespons setelah memilih metode QRIS",
        preconditions: "User has cart items",
        stepsToReproduce: "1. Go to checkout\n2. Select QRIS\n3. Click Pay Now",
        expectedResult: "QR code modal displays",
        actualResult: "Button remains unresponsive and console logs 500 error",
        severity: "high",
        priority: "P1",
        evidence: "https://example.com/log.png",
      }),
      provider: "google" as const,
      model: "gemini-2.0-flash",
      usage: { promptTokens: 100, completionTokens: 80, totalTokens: 180 },
    };

    const callLLMSpy = vi.spyOn(aiService, "callLLM").mockResolvedValue(mockLlmResponse as unknown as aiService.CallLLMResult);

    const res = await actionIssueAgent(
      {
        prompt: "Di checkout pas milih QRIS tombol bayar ga jalan ada error 500",
        project: "E-Commerce",
        preset: "standard",
      },
      { provider: "google", model: "gemini-2.0-flash", apiKey: "test" }
    );

    expect(res.hasTicketData).toBe(true);
    expect(res.ticket).not.toBeNull();
    expect(res.ticket?.title).toBe("[Checkout] - Tombol Bayar Sekarang tidak merespons setelah memilih metode QRIS");
    expect(res.ticket?.module).toBe("Checkout");
    expect(res.ticket?.bugType).toBe("Functional");
    expect(res.ticket?.severity).toBe("high");
    expect(res.ticket?.priority).toBe("P1");
    expect(res.ticket?.stepsToReproduce).toContain("1. Go to checkout");

    callLLMSpy.mockRestore();
  });

  it("normalizes unknown severity and bugType to safe fallbacks", async () => {
    const mockLlmResponse = {
      content: JSON.stringify({
        has_ticket_data: true,
        chat_title: "Broken layout",
        assistant_reply: "Drafted bug",
        project: "General",
        module: "UI",
        bugType: "Cosmetic", // Not standard in Aksora -> should map safely or fallback
        title: "[UI] - Button misaligned",
        preconditions: "None",
        stepsToReproduce: "1. Open page",
        expectedResult: "Aligned properly",
        actualResult: "Misaligned",
        severity: "catastrophic", // Invalid severity -> fallback to medium
        priority: "URGENT", // Invalid priority -> fallback to P2
      }),
      provider: "google" as const,
      model: "gemini-2.0-flash",
      usage: { promptTokens: 50, completionTokens: 50, totalTokens: 100 },
    };

    const callLLMSpy = vi.spyOn(aiService, "callLLM").mockResolvedValue(mockLlmResponse as unknown as aiService.CallLLMResult);

    const res = await actionIssueAgent(
      { prompt: "button misaligned", project: "General" },
      { provider: "google", model: "gemini-2.0-flash", apiKey: "test" }
    );

    expect(res.hasTicketData).toBe(true);
    expect(res.ticket?.severity).toBe("medium");
    expect(res.ticket?.priority).toBe("P2");
    expect(res.ticket?.bugType).toBe("Functional");

    callLLMSpy.mockRestore();
  });

  it("structures bugs with Description, Expected Result, Actual Result, Acceptance Criteria, and preserves BugSnap evidence URL", async () => {
    const mockLlmResponse = {
      content: JSON.stringify({
        has_ticket_data: true,
        chat_title: "Image Studio Brief Lost",
        assistant_reply: "Drafted bug for Image Studio.",
        project: "VanApp",
        module: "Image Studio",
        bugType: "Functional",
        title: "[Image Studio] - Brief hilang dari form setelah proses generate gambar",
        description: "Brief yang sudah diisi pengguna di Image Studio hilang dari form, sehingga pengguna harus mengisi ulang brief dan proses kerja terhambat. Dampak ini berpotensi menyebabkan kehilangan input dan menurunkan kepercayaan pengguna terhadap fitur.",
        expectedResult: "Brief yang sudah diisi tetap tersimpan dan tampil di form Image Studio setelah proses generate berjalan atau selesai.",
        actualResult: "Brief hilang dari form Image Studio dan kolom brief kembali kosong.",
        acceptanceCriteria: "☐ Setelah pengguna mengisi brief lalu menjalankan generate, isi brief tetap identik dengan input awal ketika proses selesai, gagal, atau dibatalkan.\n☐ Setelah halaman Image Studio di-refresh atau pengguna berpindah tab lalu kembali, brief yang telah disimpan tampil kembali tanpa perlu diisi ulang.",
        severity: "high",
        priority: "P1",
      }),
      provider: "google" as const,
      model: "gemini-2.0-flash",
      usage: { promptTokens: 120, completionTokens: 100, totalTokens: 220 },
    };

    const callLLMSpy = vi.spyOn(aiService, "callLLM").mockResolvedValue(mockLlmResponse as unknown as aiService.CallLLMResult);

    const promptText = "https://bugsnap.akusaraproject.my.id/v/4028ab27-4282-4c36-8229-082cfffca9b9\n\nbrief hilang setelah generate gambar di image studio";
    const res = await actionIssueAgent(
      { prompt: promptText, project: "VanApp" },
      { provider: "google", model: "gemini-2.0-flash", apiKey: "test" }
    );

    expect(res.hasTicketData).toBe(true);
    expect(res.ticket?.title).toBe("[Image Studio] - Brief hilang dari form setelah proses generate gambar");
    expect(res.ticket?.module).toBe("Image Studio");
    expect(res.ticket?.expectedResult).toBe("Brief yang sudah diisi tetap tersimpan dan tampil di form Image Studio setelah proses generate berjalan atau selesai.");
    expect(res.ticket?.actualResult).toBe("Brief hilang dari form Image Studio dan kolom brief kembali kosong.");
    expect(res.ticket?.stepsToReproduce).toContain("Brief yang sudah diisi pengguna di Image Studio hilang dari form");
    expect(res.ticket?.stepsToReproduce).not.toContain("Description:\n");
    expect(res.ticket?.stepsToReproduce).not.toContain("Acceptance Criteria:");
    expect(res.ticket?.stepsToReproduce).not.toContain("Steps to Reproduce");
    expect(res.ticket?.stepsToReproduce).not.toContain("1. Navigate to");
    expect(res.ticket?.evidence).toBe("https://bugsnap.akusaraproject.my.id/v/4028ab27-4282-4c36-8229-082cfffca9b9");

    callLLMSpy.mockRestore();
  });

  it("resolves Improvement workType and matches Jira synonyms instead of defaulting to Bug", async () => {
    expect(resolveWorkType("Improvement", ["Bug", "Enhancement", "Task"])).toBe("Enhancement");
    expect(resolveWorkType("New Feature", ["Bug", "Story", "Task"])).toBe("Story");
    expect(resolveWorkType("unknown-type", ["Bug", "Improvement"])).toBe("Bug");

    const mockLlmResponse = {
      content: JSON.stringify({
        has_ticket_data: true,
        chat_title: "Prompt Required Validation",
        assistant_reply: "Drafted an Improvement ticket for Home.",
        project: "VanApp",
        module: "Home",
        bugType: "Validation",
        workType: "Improvement",
        title: "[Home] - Tambahkan validasi wajib isi dan pesan error saat field prompt kosong",
        description: "Saat field prompt kosong dan tombol Start ditekan, sistem belum menampilkan validasi wajib isi.",
        expectedResult: "Sistem menampilkan pesan error 'Prompt is required' dan menahan proses.",
        actualResult: "Tidak ada pesan error yang ditampilkan saat field prompt kosong.",
        severity: "medium",
        priority: "P2",
      }),
      provider: "google" as const,
      model: "gemini-2.0-flash",
      usage: { promptTokens: 80, completionTokens: 70, totalTokens: 150 },
    };

    const callLLMSpy = vi.spyOn(aiService, "callLLM").mockResolvedValue(mockLlmResponse as unknown as aiService.CallLLMResult);

    const res = await actionIssueAgent(
      {
        prompt: "field prompt kosong harusnya ada pesan error",
        project: "VanApp",
        availableWorkTypes: ["Bug", "Enhancement", "Task"],
        activeDraft: {
          title: "[Home] - Old draft",
          workType: "Improvement",
        },
      },
      { provider: "google", model: "gemini-2.0-flash", apiKey: "test" }
    );

    expect(res.hasTicketData).toBe(true);
    expect(res.ticket?.workType).toBe("Enhancement");
    const llmArgs = callLLMSpy.mock.calls[0][0];
    expect(llmArgs.systemPrompt).toContain("WORK TYPE CLASSIFICATION RULES");
    expect(llmArgs.systemPrompt).toContain("SHORT-INPUT POLISHING");
    expect(llmArgs.systemPrompt).toContain("BUG TICKET FIELD CLARITY RULES");
    expect(llmArgs.systemPrompt).toContain("The user's notes are the primary source of truth");
    expect(llmArgs.systemPrompt).toContain("Write 1 crisp, self-contained sentence");
    expect(llmArgs.systemPrompt).toContain("CONCISE STYLE EXAMPLE");
    expect(llmArgs.userPrompt).toContain("Work Type: Improvement");
    expect(
      sanitizeIssueDescription(
        "Model VanApp belum muncul di picker ChatGPT. Model VanApp yang belum tampil belum diidentifikasi dalam laporan ini.",
      ),
    ).toBe("Model VanApp belum muncul di picker ChatGPT.");
    expect(
      sanitizeIssueDescription(
        "Berdasarkan laporan pengguna, tombol Save tidak merespons saat diklik. Detail lain tidak dijelaskan dalam laporan.",
      ),
    ).toBe("Tombol Save tidak merespons saat diklik.");
    expect(sanitizeIssueDescription("Expected Result: tombol Save menyimpan data.")).toBe("Tombol Save menyimpan data.");

    callLLMSpy.mockRestore();
  });

  it("instructs LLM not to invert Actual vs Expected for change-request phrasing with an attached current-state screenshot", async () => {
    const mockLlmResponse = {
      content: JSON.stringify({
        has_ticket_data: true,
        chat_title: "Inspiration 8 Cards Refresh",
        assistant_reply: "Drafted an Improvement ticket for Inspiration.",
        project: "VanApp",
        module: "Inspiration",
        bugType: "UI/UX",
        workType: "Improvement",
        title: "[Inspiration] - Tampilkan 8 card dan ubah gambar secara acak setiap halaman di-refresh",
        description: "Section Inspiration di halaman Home saat ini hanya menampilkan 4 card dengan gambar statis. Perlu ditingkatkan menjadi 8 card dengan gambar yang selalu berubah setiap kali halaman di-refresh.",
        expectedResult: "Section Inspiration di Home menampilkan 8 card dan gambar pada card selalu berubah setiap halaman di-refresh.",
        actualResult: "Section Inspiration di Home saat ini hanya menampilkan 4 card.",
        severity: "medium",
        priority: "P2",
      }),
      provider: "google" as const,
      model: "gemini-2.0-flash",
      usage: { promptTokens: 90, completionTokens: 80, totalTokens: 170 },
    };

    const callLLMSpy = vi.spyOn(aiService, "callLLM").mockResolvedValue(mockLlmResponse as unknown as aiService.CallLLMResult);

    const res = await actionIssueAgent(
      {
        prompt: "untuk inspiration jadi 8 card dan image selalu berubah ketika di refresh",
        project: "VanApp",
        imageBase64: "data:image/webp;base64,AAAA",
      },
      { provider: "google", model: "gemini-2.0-flash", apiKey: "test" }
    );

    expect(res.hasTicketData).toBe(true);
    expect(res.ticket?.expectedResult).toContain("8 card");
    expect(res.ticket?.actualResult).toContain("4 card");
    const llmArgs = callLLMSpy.mock.calls[0][0];
    expect(llmArgs.systemPrompt).toContain("ACTUAL vs EXPECTED DIRECTION (CRITICAL — NEVER INVERT)");
    expect(llmArgs.systemPrompt).toContain("CURRENT live app state (Actual Result)");

    callLLMSpy.mockRestore();
  });

  it("preserves screenshots from earlier turns in multi-turn chat history", async () => {
    const mockLlmResponse = {
      content: JSON.stringify({
        has_ticket_data: true,
        chat_title: "Header Overlap",
        assistant_reply: "Updated severity to critical.",
        project: "VanApp",
        module: "Header",
        bugType: "UI/UX",
        workType: "Bug",
        title: "[Header] - Overlap on mobile",
        description: "Header menu overlaps search bar on mobile.",
        expectedResult: "Header elements do not overlap.",
        actualResult: "Menu overlaps search bar.",
        severity: "critical",
        priority: "P0",
      }),
      provider: "google" as const,
      model: "gemini-2.0-flash",
    };

    const callLLMSpy = vi.spyOn(aiService, "callLLM").mockResolvedValue(mockLlmResponse as unknown as aiService.CallLLMResult);

    await actionIssueAgent(
      {
        project: "VanApp",
        messages: [
          { role: "user", content: "header overlap di mobile", imageBase64: "data:image/webp;base64,UklGRh4AAABXRUJQ" },
          { role: "assistant", content: "Drafted bug." },
          { role: "user", content: "naikkan severity jadi critical" },
        ],
      },
      { provider: "google", model: "gemini-2.0-flash", apiKey: "test" }
    );

    const llmArgs = callLLMSpy.mock.calls[0][0];
    expect(llmArgs.images).toEqual([
      { base64: "data:image/webp;base64,UklGRh4AAABXRUJQ", mimeType: undefined },
    ]);
    callLLMSpy.mockRestore();
  });
});
