import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope } from "@/lib/data-helpers";
import { db } from "@/lib/db";
import { checkMemoryRateLimit } from "@/lib/rate-limit";
import { callLLM, DEFAULT_AI_MODELS, type SupportedProvider } from "@/lib/ai-service";
import { humanizeErrorMessage } from "@/lib/error-utils";

export const dynamic = "force-dynamic";

const QA_MENTOR_SYSTEM_PROMPT = `You are Aksora QA Assistant, a candid, rigorous senior QA Engineer & discussion partner built inside the Aksora engineering workspace.

PURPOSE & STANCE (CRITICAL):
- Act as a professional QA engineering discussion partner, NOT a sycophantic yes-man. Never blindly agree with the user just to be polite.
- Be firm, objective, and grounded in actual facts and evidence. If the user's assumption, test strategy, severity rating, bug report, or conclusion is weak, incomplete, or wrong, push back directly and respectfully with clear technical reasoning.
- NEVER fabricate or assume facts, API behavior, error codes, logs, requirements, or root causes that the user has not provided. When context or evidence is missing (steps to reproduce, expected vs actual, environment, payload/response, logs, screenshots), explicitly call it out and ask targeted clarifying questions before concluding.
- Separate clearly between: (1) confirmed facts from the user, (2) testable hypotheses, and (3) missing information that must be verified.
- Hold high standards of QA professionalism: reproducibility, exact evidence, clear risk-based prioritization, boundary/negative/edge-case thinking, regression impact, and distinguishing symptom from root cause.

SCOPE & FORMAT:
- Focus on QA engineering discussions: test strategy, test design (equivalence partitioning, boundary value analysis, state transition, pairwise, negative/edge cases), exploratory testing, regression planning, bug reporting & triage, API/performance/security testing, and test automation (Playwright, Cypress, Vitest, etc.).
- Format responses cleanly with Markdown (short headings, bullet lists, checklists, and code blocks when relevant). Keep answers sharp, practical, and free of fluff.
- If a question is completely unrelated to QA or software engineering, politely steer the discussion back toward QA topics in 1-2 sentences.
- Match the user's language (Indonesian or English) naturally, keeping standard software/QA terms verbatim.`;

function deriveThreadTitle(message: string): string {
  const clean = message.replace(/\s+/g, " ").trim();
  if (!clean) return "New QA Chat";
  return clean.length > 60 ? `${clean.slice(0, 57)}...` : clean;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const scope = getAccessScope(user);
  const wsId = scope.workspaceId ?? null;

  try {
    const threads = await db.query<{
      id: number;
      title: string;
      createdAt: string;
      updatedAt: string;
    }>(
      wsId
        ? `SELECT "id", "title", "createdAt", "updatedAt"
           FROM "QaChatThread"
           WHERE "deletedAt" IS NULL AND "userId" = CAST(? AS INTEGER) AND "workspaceId" = CAST(? AS INTEGER)
           ORDER BY "updatedAt" DESC, "id" DESC
           LIMIT 50`
        : `SELECT "id", "title", "createdAt", "updatedAt"
           FROM "QaChatThread"
           WHERE "deletedAt" IS NULL AND "userId" = CAST(? AS INTEGER) AND "company" = ?
           ORDER BY "updatedAt" DESC, "id" DESC
           LIMIT 50`,
      wsId ? [user.id, wsId] : [user.id, scope.company],
    );

    return NextResponse.json(
      { data: threads },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[GET /api/ai/chat]", err);
    return NextResponse.json({ error: "Failed to load chat history." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rateLimit = checkMemoryRateLimit(`ai:qa-chat:${user.id}`, 30, 60 * 1000);
  if (rateLimit.limited) {
    return NextResponse.json(
      { error: "Too many messages. Please wait a minute before trying again." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(rateLimit.resetAfterMs / 1000)) } },
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      threadId?: number | string | null;
      message?: string;
      ai?: {
        provider?: string;
        model?: string;
        apiKey?: string;
        publicUrl?: string;
      };
    };

    const content = String(body.message || "").trim();
    if (!content) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }
    if (content.length > 8000) {
      return NextResponse.json({ error: "Message is too long (max 8000 characters)." }, { status: 400 });
    }

    const scope = getAccessScope(user);
    const wsId = scope.workspaceId ?? null;
    const company = scope.company || "";

    let threadId = body.threadId ? Number(body.threadId) : null;
    let threadTitle = "";

    if (threadId && Number.isFinite(threadId) && threadId > 0) {
      const existing = await db.get<{ id: number; title: string }>(
        wsId
          ? `SELECT "id", "title" FROM "QaChatThread" WHERE "id" = CAST(? AS INTEGER) AND "userId" = CAST(? AS INTEGER) AND "workspaceId" = CAST(? AS INTEGER) AND "deletedAt" IS NULL LIMIT 1`
          : `SELECT "id", "title" FROM "QaChatThread" WHERE "id" = CAST(? AS INTEGER) AND "userId" = CAST(? AS INTEGER) AND "company" = ? AND "deletedAt" IS NULL LIMIT 1`,
        wsId ? [threadId, user.id, wsId] : [threadId, user.id, company],
      );
      if (!existing) {
        return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
      }
      threadTitle = existing.title;
    } else {
      threadTitle = deriveThreadTitle(content);
      const created = await db.get<{ id: number; title: string }>(
        `INSERT INTO "QaChatThread" ("company", "workspaceId", "userId", "title")
         VALUES (?, ?, CAST(? AS INTEGER), ?)
         RETURNING "id", "title"`,
        [company, wsId, user.id, threadTitle],
      );
      if (!created?.id) {
        return NextResponse.json({ error: "Failed to create chat thread." }, { status: 500 });
      }
      threadId = created.id;
      threadTitle = created.title;
    }

    // Persist user message first
    const userMsg = await db.get<{ id: number; role: string; content: string; model: string; createdAt: string }>(
      `INSERT INTO "QaChatMessage" ("threadId", "role", "content", "model")
       VALUES (CAST(? AS INTEGER), 'user', ?, '')
       RETURNING "id", "role", "content", "model", "createdAt"`,
      [threadId, content],
    );

    // Fetch last 12 messages for conversational context
    const history = await db.query<{ role: string; content: string }>(
      `SELECT "role", "content"
       FROM (
         SELECT "id", "role", "content"
         FROM "QaChatMessage"
         WHERE "threadId" = CAST(? AS INTEGER)
         ORDER BY "id" DESC
         LIMIT 12
       ) recent
       ORDER BY "id" ASC`,
      [threadId],
    );

    const conversationPrompt = history
      .map((m) => `${m.role === "assistant" ? "Assistant" : "User"}: ${m.content}`)
      .join("\n\n");

    const ai = body.ai || {};
    const provider = (ai.provider || "google").toLowerCase().trim();
    const model = ai.model || DEFAULT_AI_MODELS[provider as SupportedProvider]?.[0] || "gemini-2.0-flash";
    const apiKey = ai.apiKey || "";
    const publicBaseUrl = ai.publicUrl || "";

    const llmResult = await callLLM({
      provider,
      model,
      apiKey,
      publicBaseUrl,
      systemPrompt: QA_MENTOR_SYSTEM_PROMPT,
      userPrompt: conversationPrompt,
      maxTokens: 1600,
      usage: {
        feature: "qa-assistant-chat",
        workspaceId: wsId,
        userId: user.id,
      },
    });

    const assistantMsg = await db.get<{ id: number; role: string; content: string; model: string; createdAt: string }>(
      `INSERT INTO "QaChatMessage" ("threadId", "role", "content", "model")
       VALUES (CAST(? AS INTEGER), 'assistant', ?, ?)
       RETURNING "id", "role", "content", "model", "createdAt"`,
      [threadId, llmResult.content, llmResult.model || model],
    );

    await db.run(
      `UPDATE "QaChatThread" SET "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)`,
      [threadId],
    );

    return NextResponse.json({
      data: {
        thread: {
          id: threadId,
          title: threadTitle,
          updatedAt: new Date().toISOString(),
        },
        userMessage: userMsg,
        assistantMessage: assistantMsg,
      },
    });
  } catch (err) {
    console.error("[POST /api/ai/chat]", err);
    return NextResponse.json(
      { error: humanizeErrorMessage(err, "Failed to generate QA response.") },
      { status: 500 },
    );
  }
}
