import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { checkMemoryRateLimit } from "@/lib/rate-limit";
import { callLLM, DEFAULT_AI_MODELS, type SupportedProvider } from "@/lib/ai-service";
import {
  actionCheckDuplicateBugs,
  actionExportAutomation,
  actionAssembleSmokeSuite,
  actionAnalyzeRootCause,
  actionGenerateStandup,
  actionAnalyzeScreenshot,
  actionDetectFlakyTests,
  actionGenerateReleaseNotes,
  actionQaCopilotQuery,
  actionIssueAgent,
  parseJsonSafe,
} from "@/lib/ai-qa-actions";
import { formatStepScenario } from "@/lib/test-step-utils";
import { humanizeErrorMessage } from "@/lib/error-utils";
import { db } from "@/lib/db";

function tokenizeForSimilarity(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3)
  );
}

function computeTokenSimilarity(a: string, b: string): number {
  const setA = tokenizeForSimilarity(a);
  const setB = tokenizeForSimilarity(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  return intersection / Math.min(setA.size, setB.size);
}

export const dynamic = "force-dynamic";

async function getBugWorkspaceContext(workspaceId?: number | null) {
  let workspaceMemory = "";
  let availableWorkTypes: string[] = [];
  if (!workspaceId) return { workspaceMemory, availableWorkTypes };
  try {
    const { db } = await import("@/lib/db");
    const { fetchTrackerLabels, fetchTrackerWorkTypes } = await import("@/lib/issue-trackers");
    const [recentBugs, activeTracker] = await Promise.all([
      db.query<{ module?: string; title?: string; suggestedDev?: string }>(
        `SELECT "module", "title", "suggestedDev" FROM "Bug" WHERE "workspaceId" = ? AND ("deletedAt" IS NULL OR "deletedAt" = '') ORDER BY "createdAt" DESC LIMIT 8`,
        [workspaceId]
      ),
      db.get<import("@/lib/issue-trackers").TrackerRow>(
        `SELECT * FROM "IssueTracker" WHERE "workspaceId" = ? AND "enabled" = 1 AND "deletedAt" IS NULL ORDER BY CASE WHEN "kind" = 'jira' THEN 0 ELSE 1 END, "id" ASC LIMIT 1`,
        [workspaceId]
      ),
    ]);
    let availableLabels: string[] = [];
    if (activeTracker?.enabled) {
      const [wt, lb] = await Promise.all([
        fetchTrackerWorkTypes(activeTracker).catch(() => ({ workTypes: [] as string[] })),
        fetchTrackerLabels(activeTracker).catch(() => [] as string[]),
      ]);
      availableWorkTypes = wt.workTypes;
      availableLabels = lb;
    }
    if (recentBugs.length > 0) {
      const knownModules = Array.from(new Set(recentBugs.map((b) => b.module).filter(Boolean)));
      const knownDevs = Array.from(new Set(recentBugs.map((b) => b.suggestedDev).filter(Boolean)));
      const recentTitles = recentBugs.slice(0, 4).map((b) => b.title).filter(Boolean);
      workspaceMemory = `WORKSPACE DEFECT CONTEXT & MODULE MEMORY:\n- Known Modules: ${knownModules.join(", ")}${knownDevs.length > 0 ? `\n- Known Devs: ${knownDevs.join(", ")}` : ""}\n- Recent Reported Bugs in workspace (match this [Module] naming & clear style):\n  * ${recentTitles.join("\n  * ")}`;
    }
    if (availableWorkTypes.length > 0) {
      workspaceMemory = `${workspaceMemory ? `${workspaceMemory}\n` : ""}AVAILABLE JIRA WORK TYPES: ${availableWorkTypes.join(", ")}. Choose the most accurate workType from this list for the ticket.`;
    }
    if (availableLabels.length > 0) {
      workspaceMemory = `${workspaceMemory ? `${workspaceMemory}\n` : ""}AVAILABLE LABELS: ${availableLabels.join(", ")}. Always pick the closest matching scope/domain label as suggestedScope (e.g., from recent scope history, module name, or Frontend/FE for UI/UX issues and Backend/BE for API issues); return null only if none of the labels relate to scope/domain.`;
    }
  } catch {
    // keep AI call resilient if DB lookup fails
  }
  return { workspaceMemory, availableWorkTypes };
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Rate limiting: max 30 AI requests per minute per user to prevent abuse and token exhaustion
  const rateLimit = checkMemoryRateLimit(`ai:qa-agent:${user.id}`, 30, 60 * 1000);
  if (rateLimit.limited) {
    return NextResponse.json(
      { error: "Too many AI requests. Please wait a minute before trying again." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(rateLimit.resetAfterMs / 1000)) } }
    );
  }

  try {
    const body = (await req.json()) as {
      action: string;
      payload: Record<string, unknown>;
      ai?: {
        provider?: string;
        model?: string;
        apiKey?: string;
        publicUrl?: string;
      };
    };

    if (!body || !body.action) {
      return NextResponse.json({ error: "Action is required" }, { status: 400 });
    }

    const ai = body.ai || {};
    const provider = (ai.provider || "google").toLowerCase().trim();
    const model = ai.model || DEFAULT_AI_MODELS[provider as SupportedProvider]?.[0] || "gemini-2.0-flash";
    const apiKey = ai.apiKey || "";
    const publicBaseUrl = ai.publicUrl || "";
    const usage = { feature: `qa-agent:${body.action}`, workspaceId: user.activeWorkspaceId ?? null, userId: user.id };

    // 1. Action: Generate Test Cases from User Story / Spec / UI Mockup
    if (body.action === "generate_cases") {
      const story = String(body.payload?.story || "").trim();
      const featureName = String(body.payload?.featureName || "").trim();
      const imageBase64 = typeof body.payload?.imageBase64 === "string" ? body.payload.imageBase64.trim() : "";
      const mimeType = typeof body.payload?.mimeType === "string" ? body.payload.mimeType : undefined;
      const images = Array.isArray(body.payload?.images)
        ? (body.payload.images as Array<string | { base64: string; mimeType?: string }>)
        : undefined;
      const hasImages = Boolean(imageBase64 || (images && images.length > 0));

      if (!story && !hasImages) {
        return NextResponse.json({ error: "User story, specification, or UI screenshot image is required" }, { status: 400 });
      }

      const systemPrompt = `You are an expert QA Lead engineer specializing in requirements analysis and UI visual test design.
Analyze the user story, requirement specification, and/or attached UI screenshot/mockup.
Generate 6 to 15 comprehensive test cases covering positive (happy path), negative (validation errors, edge bounds, permissions), and edge (boundaries, limits, responsive state, empty/overflow data) scenarios.

If a UI screenshot or design mockup is provided:
- Visually inspect and extract all visible UI controls, buttons, forms, inputs, navigation, badges, error states, and modal dialogs.
- Formulate specific test cases targeting the interactive elements, layout validation, input validation rules, and error states visible in the screenshot.
- In "rationale", cite the visual element from the screenshot that justifies the test (e.g., "Generated based on the visible 'Confirm Payment' button and CVV input field in the attached UI mockup").

If text specification is provided:
- Cite the spec in "rationale": ONE sentence quoting the exact spec text that justifies it, e.g. "Generated because the spec states: 'OTP expires after 5 minutes'".

Set "suggested": false when explicitly requested or directly visible in the spec/UI, and true for extra edge variants the spec/UI does not mention.

Respond ONLY with valid JSON in this exact structure with no extra prose or markdown code fences:
{
  "testCases": [
    {
      "caseName": "Brief descriptive title (e.g., Valid login with correct credentials)",
      "preCondition": "Prerequisites needed before test",
      "testStep": "1. Step one\\n2. Step two\\n3. Step three",
      "expectedResult": "Expected outcome",
      "typeCase": "functional", // functional | negative | boundary | security
      "priority": "high", // high | medium | low
      "category": "positive", // positive | negative | edge
      "rationale": "Generated because ...",
      "suggested": false
    }
  ]
}`;

      const userPrompt = `${featureName ? `Feature Name: ${featureName}\n\n` : ""}${story ? `User Story / Specification:\n${story}` : "Attached UI screenshot/mockup for test case generation."}`;

      const res = await callLLM({
        provider,
        model,
        apiKey,
        publicBaseUrl,
        systemPrompt,
        userPrompt,
        imageBase64: imageBase64 || undefined,
        mimeType,
        images,
        jsonMode: true,
        maxTokens: 5000,
        usage: { feature: "generate_cases", workspaceId: user.activeWorkspaceId ?? null, userId: user.id },
      });

      const parsed = parseJsonSafe<{ testCases: Array<Record<string, unknown>> }>(res.content, { testCases: [] });
      const categories = ["positive", "negative", "edge"];
      const testCases = (Array.isArray(parsed.testCases) ? parsed.testCases : []).map((tc) => {
        const category = String(tc.category || "").toLowerCase();
        return {
          ...tc,
          testStep: formatStepScenario(String(tc.testStep || "")),
          category: categories.includes(category) ? category : "positive",
          rationale: String(tc.rationale || ""),
          suggested: tc.suggested === true || tc.suggested === "true",
        };
      });

      return NextResponse.json({
        data: {
          testCases,
          provider,
          model,
        },
      });
    }

    // 2. Action: Auto-Standardize Bug Report
    if (body.action === "enhance_bug") {
      const rawText = String(body.payload?.rawText || "").trim();
      const currentTitle = String(body.payload?.title || "").trim();
      const imageBase64 = typeof body.payload?.imageBase64 === "string" ? body.payload.imageBase64.trim() : "";
      const mimeType = typeof body.payload?.mimeType === "string" ? body.payload.mimeType : undefined;
      const images = Array.isArray(body.payload?.images)
        ? (body.payload.images as Array<string | { base64: string; mimeType?: string }>)
        : undefined;
      const evidence = typeof body.payload?.evidence === "string" ? body.payload.evidence.trim() : "";
      const hasAnyImage = Boolean(imageBase64 || (images && images.length > 0) || evidence);

      if (!rawText && !currentTitle && !hasAnyImage) {
        return NextResponse.json({ error: "Bug description, title, or screenshot image is required" }, { status: 400 });
      }

      const { workspaceMemory, availableWorkTypes } = await getBugWorkspaceContext(user.activeWorkspaceId);
      const allowedWorkTypes =
        availableWorkTypes.length > 0 ? availableWorkTypes : ["Bug", "Improvement", "New Feature", "Task"];

      const { BUG_WRITING_CLARITY_RULES, resolveWorkType, sanitizeIssueDescription } = await import("@/lib/ai-issue-agent");

      const systemPrompt = `You are a Senior QA Specialist and Vision Triage Engineer.
Transform rough, informal notes and/or attached screenshot into a standardized, clear, unambiguous engineering ticket.
The QA notes are the primary source of truth for intent: determine whether the notes describe a broken symptom (Actual Result) or a requested change/target state (Expected Result).
By default, an attached screenshot shows the CURRENT live app state (Actual Result) — current UI state/counts, error banners, crash traces, HTTP 4xx/5xx status codes, broken alignment, or missing assets. Only treat a screenshot as Expected Result / design reference if the QA notes explicitly call it a design, mockup, Figma, or reference.
Never copy user-generated content visible in the screenshot (generated text, prompts, captions, names of user content) into the ticket unless the QA notes mention it.
Classify "workType" strictly from [${allowedWorkTypes.join(", ")}] based on user intent (Bug for broken/error/crash behavior; Improvement/Enhancement for UX, missing validation, or workflow polish on a working feature; New Feature/Story for brand new capability; Task for operational/technical work). Do NOT default to Bug if the user is requesting an improvement.

${BUG_WRITING_CLARITY_RULES}
${workspaceMemory ? `\n${workspaceMemory}\n` : ""}
Respond ONLY with valid JSON in this exact structure with no extra markdown. suggestedSeverity must be one of: Critical, Major, Minor, Low.
{
  "title": "[ModuleName] - Specific concise title in the user's language (no vague words)",
  "workType": "Best match from [${allowedWorkTypes.join(" | ")}]",
  "stepsToReproduce": "1 concise factual sentence (max ~20 words) stating where it occurs and the core issue/change — zero generic impact filler",
  "expectedResult": "1 short verifiable sentence, or concise '- ' bullets if 2+ points",
  "actualResult": "1 short observable sentence, or concise '- ' bullets if 2+ points",
  "suspectedCause": "Brief evidence-based technical hypothesis or null",
  "suggestedSeverity": "Major",
  "suggestedDev": "Matched developer name from history or null",
  "suggestedScope": "Matched label from available labels or null"
}`;

      const userPrompt = `${currentTitle ? `Title draft: ${currentTitle}\n\n` : ""}${rawText ? `Notes from QA:\n${rawText}\n\n` : ""}${hasAnyImage ? "Attached screenshot(s) (supporting visual context; the QA notes above define the defect)." : ""}`;

      const res = await callLLM({
        provider,
        model,
        apiKey,
        publicBaseUrl,
        systemPrompt,
        userPrompt,
        imageBase64: imageBase64 || undefined,
        mimeType,
        images,
        evidence: evidence || undefined,
        jsonMode: true,
        maxTokens: 1500,
        usage,
      });

      const parsed = parseJsonSafe<Record<string, unknown>>(res.content, {
        title: currentTitle || "Untitled Issue Report",
        workType: allowedWorkTypes[0] || "Bug",
        stepsToReproduce: rawText || "Details to be determined",
        expectedResult: "Normal operational behavior",
        actualResult: rawText || "Observed behavior",
        suspectedCause: "Under investigation",
        suggestedSeverity: "Major",
      });

      const normalizedEnhanced = {
        ...parsed,
        stepsToReproduce: sanitizeIssueDescription(String(parsed.stepsToReproduce || "")),
        expectedResult: sanitizeIssueDescription(String(parsed.expectedResult || "")),
        actualResult: sanitizeIssueDescription(String(parsed.actualResult || "")),
        workType: resolveWorkType(String(parsed.workType || ""), allowedWorkTypes),
      };

      return NextResponse.json({ data: { enhanced: normalizedEnhanced, provider, model } });
    }

    // 2b. Action: Autonomous Issue & Bug Agent (SnapTest style)
    if (body.action === "issue_agent") {
      const { workspaceMemory, availableWorkTypes } = await getBugWorkspaceContext(user.activeWorkspaceId);
      const projectFilter = String((body.payload as { project?: string })?.project || "").trim();

      let recentBugs: Array<{ id: number; publicToken?: string; externalTicket?: string; title: string; module?: string; suggestedDev?: string; status?: string }> = [];
      let moduleDevHints = "";
      if (user.activeWorkspaceId) {
        try {
          const whereProject = projectFilter && projectFilter !== "General" ? ` AND "project" = ?` : "";
          const params = projectFilter && projectFilter !== "General"
            ? [user.activeWorkspaceId, projectFilter]
            : [user.activeWorkspaceId];
          recentBugs = await db.query<{ id: number; publicToken?: string; externalTicket?: string; title: string; module?: string; suggestedDev?: string; status?: string }>(
            `SELECT "id", "publicToken", "externalTicket", "title", "module", "suggestedDev", "status" FROM "Bug" WHERE "workspaceId" = ? AND "deletedAt" IS NULL${whereProject} ORDER BY "createdAt" DESC LIMIT 50`,
            params
          );
          const moduleMap = new Map<string, Map<string, number>>();
          for (const b of recentBugs) {
            const mod = (b.module || "").trim();
            const dev = (b.suggestedDev || "").trim();
            if (!mod || !dev) continue;
            if (!moduleMap.has(mod)) moduleMap.set(mod, new Map());
            const devCounts = moduleMap.get(mod)!;
            devCounts.set(dev, (devCounts.get(dev) || 0) + 1);
          }
          const lines: string[] = [];
          for (const [mod, devCounts] of moduleMap.entries()) {
            const topDev = [...devCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
            if (topDev) lines.push(`- ${mod}: ${topDev}`);
          }
          moduleDevHints = lines.slice(0, 15).join("\n");
        } catch {
          // non-blocking context enrichment
        }
      }

      const mergedPayload = {
        ...(body.payload || {}),
        availableWorkTypes: availableWorkTypes.length > 0 ? availableWorkTypes : undefined,
        moduleDevHints: moduleDevHints || undefined,
        customRules: [
          (body.payload as { customRules?: string })?.customRules,
          workspaceMemory,
        ].filter(Boolean).join("\n\n"),
      };

      const result = await actionIssueAgent(
        mergedPayload as Parameters<typeof actionIssueAgent>[0],
        {
          provider,
          model,
          apiKey,
          publicUrl: publicBaseUrl,
          usage,
        }
      );

      const duplicateWarnings =
        result.hasTicketData && result.ticket?.title && recentBugs.length > 0
          ? recentBugs
              .map((b) => ({
                id: b.id,
                publicToken: b.publicToken,
                externalTicket: b.externalTicket || undefined,
                title: b.title,
                status: b.status || "open",
                similarity: Math.round(computeTokenSimilarity(result.ticket!.title!, b.title) * 100),
              }))
              .filter((b) => b.similarity >= 35)
              .sort((a, b) => b.similarity - a.similarity)
              .slice(0, 3)
          : [];

      return NextResponse.json({
        data: {
          ...result,
          duplicateWarnings,
          provider,
          model,
        },
      });
    }

    // 3. Action: Convert Bug to Regression Test Case
    if (body.action === "bug_to_case") {
      const bugTitle = String(body.payload?.bugTitle || "").trim();
      const actualResult = String(body.payload?.actualResult || "").trim();
      const expectedResult = String(body.payload?.expectedResult || "").trim();
      const fixSummary = String(body.payload?.fixSummary || "").trim();
      const imageBase64 = typeof body.payload?.imageBase64 === "string" ? body.payload.imageBase64.trim() : undefined;
      const mimeType = typeof body.payload?.mimeType === "string" ? body.payload.mimeType : undefined;
      const images = Array.isArray(body.payload?.images)
        ? (body.payload.images as Array<string | { base64: string; mimeType?: string }>)
        : undefined;
      const evidence = typeof body.payload?.evidence === "string" ? body.payload.evidence.trim() : undefined;

      if (!bugTitle) {
        return NextResponse.json({ error: "Bug title is required" }, { status: 400 });
      }

      const systemPrompt = `You are a QA Automation & Regression engineer.
Given a resolved bug, its fix context, and any attached screenshots, design a regression test case to verify that this bug never recurs in future releases.

Respond ONLY with valid JSON in this exact structure with no extra prose:
{
  "caseName": "[Regression] Verify fix: ${bugTitle}",
  "preCondition": "Setup and state needed to test this fix",
  "testStep": "1. Navigate to ...\\n2. Perform action that previously triggered the defect\\n3. Verify response",
  "expectedResult": "Expected behavior confirming defect is absent",
  "typeCase": "regression",
  "priority": "high"
}`;

      const userPrompt = `Bug: ${bugTitle}\nPrevious Defect: ${actualResult || "Bug occurred"}\nExpected Behavior: ${expectedResult || "Normal operation"}\nFix Notes: ${fixSummary || "Resolved by developer"}`;

      const res = await callLLM({
        provider,
        model,
        apiKey,
        publicBaseUrl,
        systemPrompt,
        userPrompt,
        imageBase64,
        mimeType,
        images,
        evidence,
        jsonMode: true,
        maxTokens: 1200,
        usage,
      });

      const parsed = parseJsonSafe(res.content, {
        caseName: `[Regression] Verify fix: ${bugTitle}`,
        preCondition: "System deployed with latest fix",
        testStep: "1. Navigate to view\n2. Perform action\n3. Verify no defect occurs",
        expectedResult: expectedResult || "Defect does not reproduce",
        typeCase: "regression",
        priority: "high",
      });

      return NextResponse.json({ data: { testCase: parsed, provider, model } });
    }

    // 3b. Action: Structure free-text requirements into a test plan draft (Quick Test Plan)
    if (body.action === "analyze_issue_text") {
      const text = String(body.payload?.text || "").trim();
      const project = String(body.payload?.project || "General").trim();
      if (!text) {
        return NextResponse.json({ error: "Requirement text is required" }, { status: 400 });
      }

      const systemPrompt = `You are a QA Test Lead structuring testing requirements into a test plan.
Respond ONLY with valid JSON in this exact structure with no extra prose:
{
  "title": "Short test plan title (max 60 characters)",
  "scope": "Concise scope of what will be tested, based only on the requirement text",
  "project": "Project name if clearly stated in the text, otherwise null"
}`;

      const res = await callLLM({
        provider,
        model,
        apiKey,
        publicBaseUrl,
        systemPrompt,
        userPrompt: `Project: ${project}\n\nRequirements:\n${text}`,
        jsonMode: true,
        maxTokens: 800,
        usage,
      });

      const parsed = parseJsonSafe<{ title?: string; scope?: string; project?: string | null }>(res.content, {
        title: text.slice(0, 50) + " Plan",
        scope: text,
        project: null,
      });
      return NextResponse.json({ data: { ...parsed, provider, model } });
    }

    // 4. Action: QA Test Session Executive Summary
    if (body.action === "session_summary") {
      const sessionTitle = String(body.payload?.sessionTitle || "QA Test Session").trim();
      const total = Number(body.payload?.totalCases || 0);
      const passed = Number(body.payload?.passed || 0);
      const failed = Number(body.payload?.failed || 0);
      const blocked = Number(body.payload?.blocked || 0);
      const failedSummary = String(body.payload?.failedSummary || "").trim();

      const systemPrompt = `You are a QA Director preparing an executive release decision summary for Engineering & Product leaders.
Analyze the test execution numbers and failed defects, then provide a structured release report.

Respond ONLY with valid JSON in this exact structure with no extra prose:
{
  "verdict": "GO", // GO | NO_GO | CAUTION
  "headline": "One sentence verdict headline",
  "executiveSummary": "2-3 concise paragraphs covering: test coverage & pass rate, critical blockers and user impact, and final release recommendation.",
  "keyRisks": ["Risk bullet 1", "Risk bullet 2"]
}`;

      const userPrompt = `Test Session: ${sessionTitle}\nMetrics: Total=${total}, Passed=${passed}, Failed=${failed}, Blocked=${blocked}\nPass Rate: ${total > 0 ? Math.round((passed / total) * 100) : 0}%\n\nFailed Defects Summary:\n${failedSummary || "None specified"}`;

      const res = await callLLM({
        provider,
        model,
        apiKey,
        publicBaseUrl,
        systemPrompt,
        userPrompt,
        jsonMode: true,
        maxTokens: 2000,
        usage,
      });

      const parsed = parseJsonSafe(res.content, {
        verdict: failed > 0 ? "CAUTION" : "GO",
        headline: `${sessionTitle} executed with ${passed}/${total} passed cases.`,
        executiveSummary: `Test session completed with ${passed} passed and ${failed} failed cases. Review critical findings before production sign-off.`,
        keyRisks: failedSummary ? [failedSummary.slice(0, 100)] : [],
      });

      return NextResponse.json({ data: { report: parsed, provider, model } });
    }

    const aiCtx = { provider, model, apiKey, publicUrl: publicBaseUrl, usage };

    // 5. Action: Duplicate Bug Detector
    if (body.action === "check_duplicate_bugs") {
      const data = await actionCheckDuplicateBugs(body.payload as unknown as Parameters<typeof actionCheckDuplicateBugs>[0], aiCtx);
      return NextResponse.json({ data: { ...data, provider, model } });
    }

    // 6. Action: Export Test Automation Script (Playwright / Cypress)
    if (body.action === "export_automation") {
      const data = await actionExportAutomation(body.payload as unknown as Parameters<typeof actionExportAutomation>[0], aiCtx);
      return NextResponse.json({ data: { ...data, provider, model } });
    }

    // 7. Action: Assemble Targeted Smoke Suite
    if (body.action === "assemble_smoke_suite") {
      const data = await actionAssembleSmokeSuite(body.payload as unknown as Parameters<typeof actionAssembleSmokeSuite>[0], aiCtx);
      return NextResponse.json({ data: { ...data, provider, model } });
    }

    // 8. Action: Developer Root Cause & Code Hint
    if (body.action === "analyze_root_cause") {
      const data = await actionAnalyzeRootCause(body.payload as unknown as Parameters<typeof actionAnalyzeRootCause>[0], aiCtx);
      return NextResponse.json({ data: { ...data, provider, model } });
    }

    // 9. Action: Daily Standup & QA Progress Digest
    if (body.action === "generate_standup") {
      const data = await actionGenerateStandup(body.payload as unknown as Parameters<typeof actionGenerateStandup>[0], aiCtx);
      return NextResponse.json({ data: { ...data, provider, model } });
    }

    // 10. Action: Screenshot & Error Image OCR Analyzer
    if (body.action === "analyze_screenshot") {
      const data = await actionAnalyzeScreenshot(body.payload as unknown as Parameters<typeof actionAnalyzeScreenshot>[0], aiCtx);
      return NextResponse.json({ data: { ...data, provider, model } });
    }

    // 11. Action: Detect Flaky Tests
    if (body.action === "detect_flaky_tests") {
      // Real history from CaseVerdict in the caller's scope (client-sent history is ignored).
      const { getAccessScope } = await import("@/lib/data-helpers");
      const { params, getScopedAndClause } = getAccessScope(user);
      const suiteId = String(body.payload?.suiteId || "").trim();
      const suiteFilter = suiteId ? ` AND tc."testSuiteId" = ?` : "";
      const rows = await db.query<{ testCaseId: number; tcId: string; caseName: string; verdict: string }>(
        `SELECT cv."testCaseId", tc."tcId", tc."caseName", cv."verdict"
         FROM "CaseVerdict" cv
         JOIN "TestCase" tc ON cv."testCaseId" = tc."id" AND tc."deletedAt" IS NULL
         WHERE LOWER(COALESCE(cv."verdict", '')) IN ('passed', 'failed', 'blocked') ${getScopedAndClause("cv")}${suiteFilter}
         ORDER BY cv."testCaseId", cv."executedAt" ASC, cv."id" ASC`,
        suiteId ? [...params, suiteId] : params,
      );

      const byCase = new Map<number, { testCaseId: number; tcId: string; caseName: string; verdicts: string[] }>();
      for (const r of rows) {
        const entry = byCase.get(r.testCaseId) ?? { testCaseId: r.testCaseId, tcId: r.tcId, caseName: r.caseName, verdicts: [] };
        entry.verdicts.push(r.verdict);
        byCase.set(r.testCaseId, entry);
      }
      // Only cases with enough runs to show a pattern; the AI sees the real sequence, not a sample.
      const history = Array.from(byCase.values()).filter((h) => h.verdicts.length >= 3).slice(0, 50);

      const data = await actionDetectFlakyTests({ history }, aiCtx);
      return NextResponse.json({ data: { ...data, provider, model, analyzed: history.length } });
    }

    // 12. Action: Release Notes & Changelog Generator
    if (body.action === "generate_release_notes") {
      const data = await actionGenerateReleaseNotes(body.payload as unknown as Parameters<typeof actionGenerateReleaseNotes>[0], aiCtx);
      return NextResponse.json({ data: { ...data, provider, model } });
    }

    // 14. Action: Weekly report narrative (digest built on client from data already loaded)
    if (body.action === "weekly_summary") {
      const digest = String(body.payload?.digest || "").trim().slice(0, 8000);
      if (!digest) return NextResponse.json({ error: "Report digest is required" }, { status: 400 });
      const lang = user.locale === "id" ? "Indonesian (Bahasa Indonesia)" : "English";
      const res = await callLLM({
        provider,
        model,
        apiKey,
        publicBaseUrl,
        systemPrompt: `You are a QA lead writing a short weekly quality update for engineering and product managers.
Use ONLY the numbers and facts in the digest. Do not invent counts, names, or dates. If something is missing, say "not reported".
Write the summary in ${lang}: 4-6 short sentences covering overall quality, notable open risks, progress on tasks, and one recommended next step.
Respond ONLY with JSON: {"summary": "..."}`,
        userPrompt: digest,
        jsonMode: true,
        maxTokens: 700,
        usage,
      });
      const parsed = parseJsonSafe<{ summary?: string }>(res.content, { summary: "" });
      return NextResponse.json({ data: { summary: String(parsed.summary || "").trim(), provider, model } });
    }

    // 13. Action: Natural Language QA Copilot Query
    if (body.action === "qa_copilot_query") {
      // Context is built here from the caller's scope; client-sent contextData is ignored.
      const { getAccessScope } = await import("@/lib/data-helpers");
      const scope = getAccessScope(user);
      const bugs = await db.query<{ title: string; severity: string; status: string; project: string }>(
        `SELECT "title", "severity", "status", "project" FROM "Bug"
         WHERE "deletedAt" IS NULL${scope.andWhere} ORDER BY "createdAt" DESC LIMIT 200`,
        scope.params,
      );
      const tasks = await db.query<{ title: string; status: string; priority: string; project: string }>(
        `SELECT "title", "status", "priority", "project" FROM "Task"
         WHERE "deletedAt" IS NULL${scope.andWhere} ORDER BY "createdAt" DESC LIMIT 100`,
        scope.params,
      );
      const contextData = [
        `Bugs (latest ${bugs.length}):`,
        ...bugs.map((b) => `- [${b.severity}] ${b.title} | status: ${b.status} | project: ${b.project || "-"}`),
        `Tasks (latest ${tasks.length}):`,
        ...tasks.map((t) => `- [${t.priority}] ${t.title} | status: ${t.status} | project: ${t.project || "-"}`),
      ].join("\n").slice(0, 12000);

      const lang = user.locale === "id" ? "Answer in Indonesian (Bahasa Indonesia). " : "";
      const data = await actionQaCopilotQuery({ query: `${lang}${String(body.payload?.query || "")}`, contextData }, aiCtx);
      return NextResponse.json({ data: { ...data, provider, model } });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: humanizeErrorMessage(err, "AI Agent execution failed. Please verify your AI settings.") },
      { status: 500 }
    );
  }
}
