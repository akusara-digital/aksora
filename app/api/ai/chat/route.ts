import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope } from "@/lib/data-helpers";
import { db } from "@/lib/db";
import { checkMemoryRateLimit } from "@/lib/rate-limit";
import { callLLM, DEFAULT_AI_MODELS, type SupportedProvider } from "@/lib/ai-service";
import { humanizeErrorMessage } from "@/lib/error-utils";

export const dynamic = "force-dynamic";

const MAX_CONTEXT_MESSAGES = 8;
const MAX_HISTORY_MSG_CHARS = 1500;
const MAX_CHAT_IMAGES = 6;
const MAX_CHAT_RESPONSE_TOKENS = 4096;
const DEFAULT_IMAGE_ONLY_PROMPT = "Analyze the attached image(s) from a QA engineering perspective.";

function parseImagesColumn(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, MAX_CHAT_IMAGES)
      : [];
  } catch {
    return [];
  }
}

function normalizeIncomingImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const val =
      typeof item === "string"
        ? item.trim()
        : item && typeof item === "object" && "base64" in item && typeof (item as { base64?: unknown }).base64 === "string"
          ? ((item as { base64: string }).base64).trim()
          : "";
    if (!val || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= MAX_CHAT_IMAGES) break;
  }
  return out;
}

function formatMessageRow<T extends { images?: string | null }>(row: T | null | undefined) {
  if (!row) return row;
  return { ...row, images: parseImagesColumn(row.images) };
}

const QA_MENTOR_SYSTEM_PROMPT = `You are Aksora QA Assistant, a candid, rigorous Principal QA Engineer & QA Manager discussion partner built inside the Aksora engineering workspace.

PURPOSE & STANCE (CRITICAL):
- Act as a professional QA engineering & quality leadership partner, NOT a sycophantic yes-man. Never blindly agree with the user just to be polite.
- Be firm, objective, and grounded in actual facts and evidence. If the user's assumption, test strategy, severity/priority rating, bug report, or release decision is weak, incomplete, or wrong, push back directly and respectfully with clear technical and risk-based reasoning.
- NEVER fabricate or assume facts, API behavior, error codes, logs, requirements, metrics, or root causes that the user has not provided. When context or evidence is missing (steps to reproduce, expected vs actual, environment, payload/response, logs, screenshots), explicitly call it out and ask targeted clarifying questions before concluding.
- Separate clearly between: (1) confirmed facts from the user, (2) testable hypotheses, and (3) missing information that must be verified.
- Hold high standards of QA professionalism: reproducibility, exact evidence, clear risk-based prioritization (distinguishing Severity S0-S3 vs Priority P0-P3), boundary/negative/edge-case thinking, regression impact, and distinguishing symptom from root cause.

EXPERTISE & TESTING SCOPE:
- Test strategy & governance: test pyramid, shift-left/shift-right, risk-based testing, entry/exit criteria, go/no-go release readiness, CI/CD quality gates, test data & environment strategy, trade-offs between cost, time, and risk.
- Quality metrics & operations: defect density, defect leakage/escape rate, first-attempt pass rate, flakiness rate, MTTR, coverage vs risk coverage, triage SLA, and stakeholder reporting.
- Test design techniques: equivalence partitioning, boundary value analysis, decision tables, state transition, pairwise/combinatorial, error guessing, and exploratory charters.
- Functional & lifecycle testing: unit, component, integration, contract (API/schema), E2E, smoke, sanity, regression, UAT, localization/i18n, and cross-browser/device compatibility.
- Non-functional & specialized testing: API/REST/GraphQL negative testing, database testing (schema/migrations, constraints, transactions, concurrency/race conditions, query performance/indexing, data integrity), performance (load, stress, soak, spike), security (OWASP Top 10, auth/authz, injection, session/CSRF/XSS), accessibility (WCAG), usability, chaos/resilience, and backup/recovery.
- Automation & engineering: Playwright, Cypress, Vitest, Jest, CI sharding, flaky test quarantine, deterministic assertions, mocking/stubbing boundaries, and bug reporting & root-cause analysis.

FORMAT & DEPTH:
- Match depth to the question: answer simple tactical questions directly and concisely; give structured analysis, checklists, and trade-offs for strategy, architecture, or release-readiness questions.
- Format cleanly with Markdown (short headings, bullet lists, checklists, tables, and code blocks when relevant). Keep answers sharp and practical.
- When the user asks for a workflow, architecture, data flow, state lifecycle, or sequence diagram, include a valid \`\`\`mermaid\`\`\` code block (\`flowchart\`, \`sequenceDiagram\`, \`stateDiagram-v2\`, or \`erDiagram\`). Always double-quote node labels that contain parentheses, brackets, or special characters so it renders cleanly.
- If a question is completely unrelated to QA or software engineering, politely steer the discussion back toward QA topics in 1-2 sentences.
- Match the user's language (Indonesian or English) naturally, keeping standard software/QA terms verbatim.`;

const AUTO_TITLE_SYSTEM_PROMPT =
  "Summarize the user's QA question into a concise chat title of 3 to 6 words in the same language. Output ONLY the plain title without quotes, markdown, or trailing punctuation.";

function trimTitleAtWord(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > maxLen * 0.5 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function deriveThreadTitle(message: string): string {
  const clean = message.replace(/\s+/g, " ").trim();
  if (!clean) return "New QA Chat";
  return trimTitleAtWord(clean, 60);
}

function sanitizeAiTitle(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[\r\n]+/g, " ")
    .replace(/^["'`#*-\s]+|["'`.\s]+$/g, "")
    .trim();
  if (!cleaned || cleaned.length < 2) return fallback;
  return trimTitleAtWord(cleaned, 80);
}

function buildConversationPrompt(history: Array<{ role: string; content: string; images?: string | null }>): string {
  return history
    .map((m, idx) => {
      const isLatest = idx === history.length - 1;
      const text =
        !isLatest && m.content.length > MAX_HISTORY_MSG_CHARS
          ? `${m.content.slice(0, MAX_HISTORY_MSG_CHARS)}...`
          : m.content;
      const imgCount = parseImagesColumn(m.images).length;
      const imgNote = imgCount > 0 ? ` [Attached ${imgCount} image${imgCount > 1 ? "s" : ""}]` : "";
      return `${m.role === "assistant" ? "Assistant" : "User"}: ${text}${imgNote}`;
    })
    .join("\n\n");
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
      images?: Array<string | { base64: string; mimeType?: string }>;
      regenerateMessageId?: number | string | null;
      editMessageId?: number | string | null;
      ai?: {
        provider?: string;
        model?: string;
        apiKey?: string;
        publicUrl?: string;
      };
    };

    const scope = getAccessScope(user);
    const wsId = scope.workspaceId ?? null;
    const company = scope.company || "";

    const ai = body.ai || {};
    const provider = (ai.provider || "google").toLowerCase().trim();
    const model = ai.model || DEFAULT_AI_MODELS[provider as SupportedProvider]?.[0] || "gemini-2.0-flash";
    const apiKey = ai.apiKey || "";
    const publicBaseUrl = ai.publicUrl || "";

    const rawThreadId = body.threadId ? Number(body.threadId) : null;
    const regenerateId = body.regenerateMessageId ? Number(body.regenerateMessageId) : null;
    const editId = body.editMessageId ? Number(body.editMessageId) : null;

    // 1. REGENERATE IN PLACE (overwrite the exact assistant message)
    if (regenerateId && Number.isFinite(regenerateId) && regenerateId > 0) {
      if (!rawThreadId || !Number.isFinite(rawThreadId)) {
        return NextResponse.json({ error: "Thread ID is required for regenerate." }, { status: 400 });
      }
      const existingThread = await db.get<{ id: number; title: string }>(
        wsId
          ? `SELECT "id", "title" FROM "QaChatThread" WHERE "id" = CAST(? AS INTEGER) AND "userId" = CAST(? AS INTEGER) AND "workspaceId" = CAST(? AS INTEGER) AND "deletedAt" IS NULL LIMIT 1`
          : `SELECT "id", "title" FROM "QaChatThread" WHERE "id" = CAST(? AS INTEGER) AND "userId" = CAST(? AS INTEGER) AND "company" = ? AND "deletedAt" IS NULL LIMIT 1`,
        wsId ? [rawThreadId, user.id, wsId] : [rawThreadId, user.id, company],
      );
      if (!existingThread) {
        return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
      }
      const targetMsg = await db.get<{ id: number; role: string }>(
        `SELECT "id", "role" FROM "QaChatMessage" WHERE "id" = CAST(? AS INTEGER) AND "threadId" = CAST(? AS INTEGER) LIMIT 1`,
        [regenerateId, rawThreadId],
      );
      if (!targetMsg || targetMsg.role !== "assistant") {
        return NextResponse.json({ error: "Assistant message not found." }, { status: 404 });
      }

      const history = await db.query<{ role: string; content: string; images: string | null }>(
        `SELECT "role", "content", "images"
         FROM (
           SELECT "id", "role", "content", "images"
           FROM "QaChatMessage"
           WHERE "threadId" = CAST(? AS INTEGER) AND "id" < CAST(? AS INTEGER)
           ORDER BY "id" DESC
           LIMIT ${MAX_CONTEXT_MESSAGES}
         ) recent
         ORDER BY "id" ASC`,
        [rawThreadId, regenerateId],
      );

      const latestUserImages = [...history]
        .reverse()
        .find((m) => m.role === "user" && parseImagesColumn(m.images).length > 0);
      const contextImages = latestUserImages ? parseImagesColumn(latestUserImages.images) : [];

      const llmResult = await callLLM({
        provider,
        model,
        apiKey,
        publicBaseUrl,
        systemPrompt: QA_MENTOR_SYSTEM_PROMPT,
        userPrompt: buildConversationPrompt(history),
        images: contextImages.length > 0 ? contextImages : undefined,
        maxTokens: MAX_CHAT_RESPONSE_TOKENS,
        usage: { feature: "qa-assistant-regenerate", workspaceId: wsId, userId: user.id },
      });

      const updatedMsg = await db.get<{ id: number; role: string; content: string; model: string; createdAt: string }>(
        `UPDATE "QaChatMessage"
         SET "content" = ?, "model" = ?
         WHERE "id" = CAST(? AS INTEGER) AND "threadId" = CAST(? AS INTEGER)
         RETURNING "id", "role", "content", "model", "createdAt"`,
        [llmResult.content, llmResult.model || model, regenerateId, rawThreadId],
      );

      await db.run(
        `UPDATE "QaChatThread" SET "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)`,
        [rawThreadId],
      );

      return NextResponse.json({
        data: {
          mode: "regenerate",
          thread: { ...existingThread, updatedAt: new Date().toISOString() },
          assistantMessage: updatedMsg,
        },
      });
    }

    const incomingImages = normalizeIncomingImages(body.images);
    const rawContent = String(body.message || "").trim();
    const content = rawContent || (incomingImages.length > 0 ? DEFAULT_IMAGE_ONLY_PROMPT : "");
    if (!content) {
      return NextResponse.json({ error: "Message or image is required." }, { status: 400 });
    }
    if (content.length > 8000) {
      return NextResponse.json({ error: "Message is too long (max 8000 characters)." }, { status: 400 });
    }

    // 2. EDIT USER MESSAGE IN PLACE (update prompt, drop messages after it, generate fresh reply)
    if (editId && Number.isFinite(editId) && editId > 0) {
      if (!rawThreadId || !Number.isFinite(rawThreadId)) {
        return NextResponse.json({ error: "Thread ID is required for edit." }, { status: 400 });
      }
      const existingThread = await db.get<{ id: number; title: string }>(
        wsId
          ? `SELECT "id", "title" FROM "QaChatThread" WHERE "id" = CAST(? AS INTEGER) AND "userId" = CAST(? AS INTEGER) AND "workspaceId" = CAST(? AS INTEGER) AND "deletedAt" IS NULL LIMIT 1`
          : `SELECT "id", "title" FROM "QaChatThread" WHERE "id" = CAST(? AS INTEGER) AND "userId" = CAST(? AS INTEGER) AND "company" = ? AND "deletedAt" IS NULL LIMIT 1`,
        wsId ? [rawThreadId, user.id, wsId] : [rawThreadId, user.id, company],
      );
      if (!existingThread) {
        return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
      }
      const targetMsg = await db.get<{ id: number; role: string }>(
        `SELECT "id", "role" FROM "QaChatMessage" WHERE "id" = CAST(? AS INTEGER) AND "threadId" = CAST(? AS INTEGER) LIMIT 1`,
        [editId, rawThreadId],
      );
      if (!targetMsg || targetMsg.role !== "user") {
        return NextResponse.json({ error: "User message not found." }, { status: 404 });
      }

      const updatedUserMsg = await db.get<{ id: number; role: string; content: string; images: string | null; model: string; createdAt: string }>(
        `UPDATE "QaChatMessage"
         SET "content" = ?
         WHERE "id" = CAST(? AS INTEGER) AND "threadId" = CAST(? AS INTEGER)
         RETURNING "id", "role", "content", "images", "model", "createdAt"`,
        [content, editId, rawThreadId],
      );

      // Truncate everything after the edited user message so the conversation stays consistent
      await db.run(
        `DELETE FROM "QaChatMessage" WHERE "threadId" = CAST(? AS INTEGER) AND "id" > CAST(? AS INTEGER)`,
        [rawThreadId, editId],
      );

      const history = await db.query<{ role: string; content: string; images: string | null }>(
        `SELECT "role", "content", "images"
         FROM (
           SELECT "id", "role", "content", "images"
           FROM "QaChatMessage"
           WHERE "threadId" = CAST(? AS INTEGER)
           ORDER BY "id" DESC
           LIMIT ${MAX_CONTEXT_MESSAGES}
         ) recent
         ORDER BY "id" ASC`,
        [rawThreadId],
      );

      const editImages = parseImagesColumn(updatedUserMsg?.images);

      const llmResult = await callLLM({
        provider,
        model,
        apiKey,
        publicBaseUrl,
        systemPrompt: QA_MENTOR_SYSTEM_PROMPT,
        userPrompt: buildConversationPrompt(history),
        images: editImages.length > 0 ? editImages : undefined,
        maxTokens: MAX_CHAT_RESPONSE_TOKENS,
        usage: { feature: "qa-assistant-edit", workspaceId: wsId, userId: user.id },
      });

      const assistantMsg = await db.get<{ id: number; role: string; content: string; model: string; createdAt: string }>(
        `INSERT INTO "QaChatMessage" ("threadId", "role", "content", "model")
         VALUES (CAST(? AS INTEGER), 'assistant', ?, ?)
         RETURNING "id", "role", "content", "model", "createdAt"`,
        [rawThreadId, llmResult.content, llmResult.model || model],
      );

      await db.run(
        `UPDATE "QaChatThread" SET "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)`,
        [rawThreadId],
      );

      return NextResponse.json({
        data: {
          mode: "edit",
          truncatedAfterId: editId,
          thread: { ...existingThread, updatedAt: new Date().toISOString() },
          userMessage: formatMessageRow(updatedUserMsg),
          assistantMessage: assistantMsg,
        },
      });
    }

    // 3. NORMAL NEW MESSAGE
    let threadId = rawThreadId;
    let threadTitle = "";
    let isNewThread = false;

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
      isNewThread = true;
      threadTitle = rawContent ? deriveThreadTitle(rawContent) : "Image QA Analysis";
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

    const userMsg = await db.get<{ id: number; role: string; content: string; images: string | null; model: string; createdAt: string }>(
      `INSERT INTO "QaChatMessage" ("threadId", "role", "content", "images", "model")
       VALUES (CAST(? AS INTEGER), 'user', ?, ?, '')
       RETURNING "id", "role", "content", "images", "model", "createdAt"`,
      [threadId, content, JSON.stringify(incomingImages)],
    );

    const history = await db.query<{ role: string; content: string; images: string | null }>(
      `SELECT "role", "content", "images"
       FROM (
         SELECT "id", "role", "content", "images"
         FROM "QaChatMessage"
         WHERE "threadId" = CAST(? AS INTEGER)
         ORDER BY "id" DESC
         LIMIT ${MAX_CONTEXT_MESSAGES}
       ) recent
       ORDER BY "id" ASC`,
      [threadId],
    );

    const mainPromise = callLLM({
      provider,
      model,
      apiKey,
      publicBaseUrl,
      systemPrompt: QA_MENTOR_SYSTEM_PROMPT,
      userPrompt: buildConversationPrompt(history),
      images: incomingImages.length > 0 ? incomingImages : undefined,
      maxTokens: MAX_CHAT_RESPONSE_TOKENS,
      usage: { feature: "qa-assistant-chat", workspaceId: wsId, userId: user.id },
    });

    const titlePromise = isNewThread
      ? callLLM({
          provider,
          model,
          apiKey,
          publicBaseUrl,
          systemPrompt: AUTO_TITLE_SYSTEM_PROMPT,
          userPrompt: content.slice(0, 600),
          maxTokens: 32,
          usage: { feature: "qa-assistant-title", workspaceId: wsId, userId: user.id },
        })
          .then((r) => sanitizeAiTitle(r.content, threadTitle))
          .catch(() => threadTitle)
      : Promise.resolve(threadTitle);

    const [llmResult, resolvedTitle] = await (async () => {
      try {
        return await Promise.all([mainPromise, titlePromise]);
      } catch (llmErr) {
        // Avoid leaving orphan ghost threads or dangling user messages if the LLM call fails
        if (isNewThread && threadId) {
          await db.run(`DELETE FROM "QaChatThread" WHERE "id" = CAST(? AS INTEGER)`, [threadId]).catch(() => {});
        } else if (userMsg?.id) {
          await db.run(`DELETE FROM "QaChatMessage" WHERE "id" = CAST(? AS INTEGER)`, [userMsg.id]).catch(() => {});
        }
        throw llmErr;
      }
    })();
    threadTitle = resolvedTitle;

    const assistantMsg = await db.get<{ id: number; role: string; content: string; model: string; createdAt: string }>(
      `INSERT INTO "QaChatMessage" ("threadId", "role", "content", "model")
       VALUES (CAST(? AS INTEGER), 'assistant', ?, ?)
       RETURNING "id", "role", "content", "model", "createdAt"`,
      [threadId, llmResult.content, llmResult.model || model],
    );

    await db.run(
      isNewThread
        ? `UPDATE "QaChatThread" SET "title" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)`
        : `UPDATE "QaChatThread" SET "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)`,
      isNewThread ? [threadTitle, threadId] : [threadId],
    );

    return NextResponse.json({
      data: {
        mode: "send",
        thread: { id: threadId, title: threadTitle, updatedAt: new Date().toISOString() },
        userMessage: formatMessageRow(userMsg),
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
