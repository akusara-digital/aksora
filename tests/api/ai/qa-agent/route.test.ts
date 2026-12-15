import { describe, expect, it, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/ai/qa-agent/route";

// Mock dependencies
vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/ai-service", () => ({
  callLLM: vi.fn(),
  DEFAULT_AI_MODELS: {
    google: ["gemini-2.0-flash"],
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    query: vi.fn().mockResolvedValue([]),
    get: vi.fn(),
    run: vi.fn(),
  },
}));

import { getCurrentUser } from "@/lib/auth";
import { callLLM } from "@/lib/ai-service";
import { db } from "@/lib/db";

describe("QA AI Agent API (/api/ai/qa-agent)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when user is not authenticated", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({ action: "generate_cases", payload: { story: "Test story" } }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  const mockUser = { id: 1, email: "qa@example.com" } as unknown as Awaited<ReturnType<typeof getCurrentUser>>;

  it("returns 400 when action is missing", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({}),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("handles action: generate_cases successfully", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({
        testCases: [
          {
            caseName: "Valid Login",
            preCondition: "User exists",
            testStep: "1. Enter email\n2. Enter password\n3. Click Login",
            expectedResult: "Redirected to dashboard",
            typeCase: "functional",
            priority: "high",
          },
        ],
      }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({
        action: "generate_cases",
        payload: { story: "Login with valid credentials", featureName: "Auth" },
        ai: { provider: "google" },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.testCases).toHaveLength(1);
    expect(json.data.testCases[0].caseName).toBe("Valid Login");
  });

  it("handles action: generate_cases with UI image mockup", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({
        testCases: [
          {
            caseName: "Verify payment button renders and triggers QRIS modal",
            preCondition: "Cart has items",
            testStep: "1. View checkout screen\n2. Click Pay with QRIS",
            expectedResult: "QRIS dynamic code displays",
            typeCase: "functional",
            priority: "high",
            category: "positive",
            rationale: "Generated based on visible QRIS button in attached mockup",
          },
        ],
      }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({
        action: "generate_cases",
        payload: {
          featureName: "Checkout Mockup",
          imageBase64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
          mimeType: "image/png",
        },
        ai: { provider: "google" },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.testCases).toHaveLength(1);
    expect(json.data.testCases[0].rationale).toContain("attached mockup");
    expect(callLLM).toHaveBeenCalledWith(
      expect.objectContaining({
        imageBase64: expect.stringContaining("iVBORw0KGgo"),
        mimeType: "image/png",
      })
    );
  });

  it("forwards multiple images in generate_cases and evidence images in enhance_bug", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({ testCases: [], title: "[UI] - Broken icon", stepsToReproduce: "Open page", expectedResult: "Icon renders", actualResult: "Broken icon", suggestedSeverity: "Minor" }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const genReq = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({
        action: "generate_cases",
        payload: {
          featureName: "Checkout",
          images: ["data:image/webp;base64,AAA", "data:image/webp;base64,BBB"],
        },
      }),
    });
    const genRes = await POST(genReq);
    expect(genRes.status).toBe(200);
    expect(callLLM).toHaveBeenCalledWith(
      expect.objectContaining({
        images: ["data:image/webp;base64,AAA", "data:image/webp;base64,BBB"],
      })
    );

    const enhReq = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({
        action: "enhance_bug",
        payload: {
          rawText: "icon rusak di header",
          evidence: "https://cdn.example.com/header-bug.webp",
        },
      }),
    });
    const enhRes = await POST(enhReq);
    expect(enhRes.status).toBe(200);
    expect(callLLM).toHaveBeenLastCalledWith(
      expect.objectContaining({
        evidence: "https://cdn.example.com/header-bug.webp",
      })
    );
  });

  it("handles action: enhance_bug successfully", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({
        title: "[Auth] Login button fails to trigger on Safari mobile",
        stepsToReproduce: "1. Open Safari\n2. Tap login",
        expectedResult: "Form submits",
        actualResult: "No response",
        suspectedCause: "Touch event listener passive flag",
        suggestedSeverity: "Major",
      }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({
        action: "enhance_bug",
        payload: { title: "login broken on phone" },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.enhanced.title).toContain("[Auth]");
    expect(json.data.enhanced.suggestedSeverity).toBe("Major");
    expect(vi.mocked(callLLM).mock.calls[0][0].systemPrompt).toContain("BUG TICKET FIELD CLARITY RULES");
  });

  it("handles action: analyze_issue_text (Quick Test Plan) instead of Unsupported action", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({ title: "Checkout Plan", scope: "Payment flow", project: null }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({ action: "analyze_issue_text", payload: { text: "Test checkout payment", project: "Shop" } }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.title).toBe("Checkout Plan");
    expect(json.data.scope).toBe("Payment flow");
  });

  it("detect_flaky_tests builds history from CaseVerdict, ignoring client-sent history", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(db.query).mockResolvedValueOnce([
      { testCaseId: 7, tcId: "TC-007", caseName: "Login", verdict: "Passed" },
      { testCaseId: 7, tcId: "TC-007", caseName: "Login", verdict: "Failed" },
      { testCaseId: 7, tcId: "TC-007", caseName: "Login", verdict: "Passed" },
    ] as never);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({ suspects: [{ testCaseId: 7, tcId: "TC-007", caseName: "Login", flakinessRate: 66, reason: "flip", recommendation: "Investigate" }] }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({ action: "detect_flaky_tests", payload: { history: [{ testCaseId: 99, tcId: "FAKE", caseName: "Fake", verdicts: ["Passed"] }] } }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const sent = vi.mocked(callLLM).mock.calls[0][0].userPrompt;
    expect(sent).toContain("[ID:7]");
    expect(sent).toContain("Passed, Failed, Passed");
    expect(sent).not.toContain("FAKE");
  });

  it("weekly_summary returns a summary and rejects an empty digest", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({ summary: "Quality is stable." }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const ok = await POST(new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({ action: "weekly_summary", payload: { digest: "Bugs: 2 new" } }),
    }));
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.summary).toBe("Quality is stable.");

    const empty = await POST(new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({ action: "weekly_summary", payload: { digest: "  " } }),
    }));
    expect(empty.status).toBe(400);
  });

  it("qa_copilot_query builds context from DB, not from client contextData", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(db.query).mockResolvedValue([{ title: "Checkout 500", severity: "critical", status: "open", project: "Shop" }] as never);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({ answer: "1 critical bug open.", suggestedModule: "bugs", suggestedFilter: null }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const res = await POST(new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({ action: "qa_copilot_query", payload: { query: "critical open?", contextData: "FAKE-CONTEXT" } }),
    }));
    expect(res.status).toBe(200);
    const sent = vi.mocked(callLLM).mock.calls[0][0].userPrompt;
    expect(sent).toContain("Checkout 500");
    expect(sent).not.toContain("FAKE-CONTEXT");
  });

  it("handles action: bug_to_case successfully", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({
        caseName: "[Regression] Verify fix: Login button responsive",
        preCondition: "Fix deployed to staging",
        testStep: "1. Navigate to /login\n2. Click login button",
        expectedResult: "Submission succeeds without freeze",
        typeCase: "regression",
        priority: "high",
      }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({
        action: "bug_to_case",
        payload: { bugTitle: "Login button unresponsive" },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.testCase.typeCase).toBe("regression");
    expect(json.data.testCase.caseName).toContain("[Regression]");
  });

  it("handles action: session_summary successfully", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(callLLM).mockResolvedValue({
      content: JSON.stringify({
        verdict: "GO",
        headline: "Sprint 42 Release Candidate passed with 95% test coverage",
        executiveSummary: "All critical regression and functional test cases have succeeded.",
        keyRisks: ["Minor cosmetic bug on dark mode toggle"],
      }),
      provider: "google",
      model: "gemini-2.0-flash",
    });

    const req = new Request("http://localhost/api/ai/qa-agent", {
      method: "POST",
      body: JSON.stringify({
        action: "session_summary",
        payload: {
          sessionTitle: "Sprint 42 RC",
          totalCases: 20,
          passed: 19,
          failed: 1,
          blocked: 0,
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.report.verdict).toBe("GO");
    expect(json.data.report.keyRisks).toHaveLength(1);
  });
});
