import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { callLLM, DEFAULT_AI_MODELS, type SupportedProvider } from "@/lib/ai-service";
import { parseJsonSafe } from "@/lib/ai-qa-actions";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

interface SuiteToCasesPayload {
  suiteId?: number;
  title: string;
  notes?: string;
  project?: string;
  planTitle?: string;
  focusArea?: string;
  count?: number;
  mode?: "generate" | "coverage_gap";
  imageBase64?: string;
  mimeType?: string;
  includeOpenBugs?: boolean;
}

function isDuplicateCaseName(candidate: string, existingNames: string[]): boolean {
  const tokenize = (s: string) =>
    new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3));
  const candSet = tokenize(candidate);
  if (candSet.size === 0) return false;
  for (const existing of existingNames) {
    const exSet = tokenize(existing);
    if (exSet.size === 0) continue;
    let overlap = 0;
    for (const w of candSet) {
      if (exSet.has(w)) overlap++;
    }
    if (overlap / Math.min(candSet.size, exSet.size) >= 0.7) return true;
  }
  return false;
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      suite: SuiteToCasesPayload;
      ai?: {
        provider?: string;
        model?: string;
        apiKey?: string;
        publicUrl?: string;
      };
    };

    const suite = body?.suite;
    if (!suite || !suite.title?.trim()) {
      return NextResponse.json({ error: "Suite name is required" }, { status: 400 });
    }

    const ai = body.ai || {};
    const provider = (ai.provider || "google").toLowerCase().trim();
    const model = ai.model || DEFAULT_AI_MODELS[provider as SupportedProvider]?.[0] || "gemini-2.0-flash";
    const apiKey = ai.apiKey || "";
    const publicBaseUrl = ai.publicUrl || "";
    const requestedCount = Math.min(Math.max(Number(suite.count || 5), 1), 8);
    const mode = suite.mode === "coverage_gap" ? "coverage_gap" : "generate";

    let existingCaseNames: string[] = [];
    if (suite.suiteId) {
      try {
        const rows = await db.query<{ caseName: string }>(
          `SELECT "caseName" FROM "TestCase" WHERE "testSuiteId" = CAST(? AS TEXT) AND "deletedAt" IS NULL LIMIT 50`,
          [suite.suiteId],
        );
        existingCaseNames = rows.map((r) => r.caseName).filter(Boolean);
      } catch {
        // non-blocking
      }
    }

    let openBugsContext = "";
    if (suite.includeOpenBugs && user.activeWorkspaceId) {
      try {
        const whereProject = suite.project?.trim() ? ` AND "project" = ?` : "";
        const params = suite.project?.trim()
          ? [user.activeWorkspaceId, suite.project.trim()]
          : [user.activeWorkspaceId];
        const bugRows = await db.query<{ title: string; module?: string; severity?: string }>(
          `SELECT "title", "module", "severity" FROM "Bug" WHERE "workspaceId" = ? AND "deletedAt" IS NULL AND "status" NOT IN ('closed', 'rejected')${whereProject} ORDER BY "createdAt" DESC LIMIT 15`,
          params,
        );
        if (bugRows.length > 0) {
          openBugsContext = bugRows
            .map((b) => `- [${b.severity || "medium"}] ${b.module ? `(${b.module}) ` : ""}${b.title}`)
            .join("\n");
        }
      } catch {
        // non-blocking
      }
    }

    const systemPrompt =
      mode === "coverage_gap"
        ? `You are a Senior QA Test Lead and Test Architect.
Analyze the test suite, its existing test cases, and any attached UI screenshot or open bugs.
Identify the most critical COVERAGE GAPS (missing negative paths, edge cases, boundary/empty states, permissions, or error handling) that are NOT yet covered by existing test cases.
Generate ${requestedCount} new, non-duplicate test cases to close those gaps.

Respond ONLY with valid JSON in this exact structure with no extra text or markdown fences:
{
  "coverageGaps": ["Short description of gap 1", "Short description of gap 2"],
  "testCases": [
    {
      "caseName": "Clear descriptive title starting with action",
      "preCondition": "Prerequisites needed before starting this test",
      "testStep": "1. Step one\\n2. Step two\\n3. Step three",
      "expectedResult": "Observable expected outcome",
      "typeCase": "Positive",
      "priority": "High"
    }
  ]
}`
        : `You are a Senior QA Test Lead and Test Architect.
Analyze the provided test suite name, scope notes/goals, linked project, optional focus area, and any attached UI screenshot or open bugs.
Generate ${requestedCount} high-quality, practical, distinct test cases that provide comprehensive coverage for this test suite.
Do NOT duplicate any existing test cases listed in the prompt.
Ensure a balanced mix of:
1. Positive / Happy Path verification (verifying primary suite objectives)
2. Negative test scenarios (validation errors, unauthorized access, incorrect inputs)
3. Edge cases and boundary conditions (empty states, max lengths, concurrent actions, or error states)

Respond ONLY with valid JSON in this exact structure with no extra text or markdown fences:
{
  "testCases": [
    {
      "caseName": "Clear descriptive title starting with action (e.g. Verify login with valid credentials)",
      "preCondition": "Prerequisites needed before starting this test",
      "testStep": "1. Step one\\n2. Step two\\n3. Step three",
      "expectedResult": "Observable expected outcome",
      "typeCase": "Positive", // Positive | Negative
      "priority": "High" // Critical | High | Medium | Low
    }
  ]
}`;

    const userPrompt = `Test Suite Name: ${suite.title.trim()}
${suite.notes?.trim() ? `Scope / Goals:\n${suite.notes.trim()}\n` : ""}${suite.project?.trim() ? `Project: ${suite.project.trim()}\n` : ""}${suite.planTitle?.trim() ? `Linked Test Plan: ${suite.planTitle.trim()}\n` : ""}${suite.focusArea?.trim() ? `Focus Area / Requirements: ${suite.focusArea.trim()}\n` : ""}${existingCaseNames.length > 0 ? `\nExisting Test Cases (DO NOT DUPLICATE):\n${existingCaseNames.map((n) => `- ${n}`).join("\n")}\n` : ""}${openBugsContext ? `\nOpen Bugs in Project (cover regression scenarios for these):\n${openBugsContext}\n` : ""}`;

    const res = await callLLM({
      provider,
      model,
      apiKey,
      publicBaseUrl,
      systemPrompt,
      userPrompt,
      imageBase64: suite.imageBase64 || undefined,
      mimeType: suite.mimeType || undefined,
      jsonMode: true,
      maxTokens: 3000,
      usage: {
        feature: "suite_to_test_cases",
        workspaceId: user.activeWorkspaceId ?? null,
        userId: user.id,
      },
    });

    const parsed = parseJsonSafe<{
      coverageGaps?: string[];
      testCases: Array<{
        caseName: string;
        preCondition?: string;
        testStep?: string;
        expectedResult?: string;
        typeCase?: string;
        priority?: string;
      }>;
    }>(res.content, { testCases: [] });

    const rawCases = Array.isArray(parsed.testCases) ? parsed.testCases : [];
    let skippedDuplicatesCount = 0;
    const dedupedCases = rawCases.filter((tc) => {
      if (existingCaseNames.length > 0 && tc.caseName && isDuplicateCaseName(tc.caseName, existingCaseNames)) {
        skippedDuplicatesCount++;
        return false;
      }
      return true;
    });

    const testCases = dedupedCases.map((tc, idx) => ({
      caseName: tc.caseName || `Verify ${suite.title} - Scenario #${idx + 1}`,
      preCondition: tc.preCondition || "Application is deployed and accessible in QA environment",
      testStep: tc.testStep || "1. Navigate to target feature\n2. Perform verification steps\n3. Confirm expected outcome",
      expectedResult: tc.expectedResult || "Expected behavior complies with specification",
      typeCase: tc.typeCase === "Negative" ? "Negative" : "Positive",
      priority: ["Critical", "High", "Medium", "Low"].includes(tc.priority || "")
        ? tc.priority
        : "Medium",
    }));

    return NextResponse.json({
      data: {
        testCases,
        coverageGaps: Array.isArray(parsed.coverageGaps) ? parsed.coverageGaps : [],
        skippedDuplicatesCount,
        provider,
        model,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate test cases" },
      { status: 500 },
    );
  }
}
