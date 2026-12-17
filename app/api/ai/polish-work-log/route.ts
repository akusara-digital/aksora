import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import {
  callLLM,
  DEFAULT_AI_MODELS,
  LANGUAGE_MATCH_DIRECTIVE,
  type SupportedProvider,
} from "@/lib/ai-service";

export const dynamic = "force-dynamic";

const polishWorkLogSchema = z.object({
  text: z.string().trim().min(1, "Description text is required").max(4000),
  category: z.string().trim().max(100).optional(),
  project: z.string().trim().max(200).optional(),
  ai: z
    .object({
      provider: z.string().optional(),
      model: z.string().optional(),
      apiKey: z.string().optional(),
      publicUrl: z.string().optional(),
    })
    .optional(),
});

function cleanPolishedText(raw: string): string {
  return raw
    .trim()
    .replace(/^```[\w-]*\s*\n?/, "")
    .replace(/\n?```\s*$/, "")
    .replace(/^["']([\s\S]*)["']$/, "$1")
    .trim();
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawBody = await req.json().catch(() => null);
    const parsed = polishWorkLogSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request payload" },
        { status: 400 },
      );
    }

    const { text, category, project, ai } = parsed.data;
    const provider = (ai?.provider || "google").toLowerCase().trim();
    const model =
      ai?.model ||
      DEFAULT_AI_MODELS[provider as SupportedProvider]?.[0] ||
      "gemini-2.0-flash";
    const apiKey = ai?.apiKey || "";
    const publicBaseUrl = ai?.publicUrl || "";

    const systemPrompt = `You are a professional engineering and QA technical editor.
Rewrite the user's daily work log description so it reads clearly, concisely, neatly, and professionally for team and management reporting.

Rules:
- Keep every factual detail, project/module name, feature name, and technical term accurate. Never invent work, metrics, tickets, or outcomes that were not mentioned.
- Use crisp action-oriented phrasing (e.g., "Conducted UI testing for the VanApp redesign..." or clean concise bullet points if the input lists multiple distinct items).
- Keep the length proportional to the input — do not bloat a short single-line note into a long paragraph.
- Return ONLY the polished plain text. No markdown code fences, no surrounding quotes, and no introductory or explanatory text.

${LANGUAGE_MATCH_DIRECTIVE}`;

    const contextLines = [
      project ? `Project: ${project}` : null,
      category ? `Category: ${category}` : null,
    ].filter(Boolean);

    const userPrompt = `${contextLines.length > 0 ? `${contextLines.join("\n")}\n\n` : ""}Original work log description:\n${text}`;

    const res = await callLLM({
      provider,
      model,
      apiKey,
      publicBaseUrl,
      systemPrompt,
      userPrompt,
      maxTokens: 600,
      usage: {
        feature: "work_log_polish",
        workspaceId: user.activeWorkspaceId ?? null,
        userId: user.id,
      },
    });

    const polished = cleanPolishedText(res.content);
    if (!polished) {
      return NextResponse.json(
        { error: "AI returned an empty response. Please try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({
      data: {
        text: polished,
        provider: res.provider,
        model: res.model,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to polish description with AI" },
      { status: 500 },
    );
  }
}
