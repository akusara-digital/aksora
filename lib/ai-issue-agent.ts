import { callLLM } from "@/lib/ai-service";
import { parseJsonSafe, type ActionAiContext } from "@/lib/ai-qa-actions";
import { collectImageInputs } from "@/lib/ai-images";
import { extractEvidenceUrls } from "@/lib/utils";

export interface IssueAgentChatMessage {
  role: "user" | "assistant";
  content: string;
  imageBase64?: string;
  mimeType?: string;
  images?: Array<{ base64: string; mimeType?: string }>;
}

export interface IssueAgentTicketDraft {
  project?: string;
  module?: string;
  bugType?: string;
  workType?: string;
  title?: string;
  preconditions?: string;
  description?: string;
  stepsToReproduce?: string;
  acceptanceCriteria?: string;
  expectedResult?: string;
  actualResult?: string;
  severity?: string;
  priority?: string;
  evidence?: string;
  suspectedCause?: string;
  suggestedDev?: string;
  suggestedScope?: string;
}

export interface IssueAgentPayload {
  messages?: IssueAgentChatMessage[];
  prompt?: string;
  project?: string;
  preset?: "standard" | "compact" | "technical";
  activeDraft?: IssueAgentTicketDraft;
  imageBase64?: string;
  mimeType?: string;
  images?: Array<{ base64: string; mimeType?: string }>;
  errorLog?: string;
  moduleDevHints?: string;
  customRules?: string;
  availableWorkTypes?: string[];
}

export interface IssueAgentResult {
  hasTicketData: boolean;
  chatTitle: string;
  assistantReply: string;
  ticket: IssueAgentTicketDraft | null;
}

const WORK_TYPE_SYNONYMS: Record<string, string[]> = {
  improvement: ["improvement", "enhancement", "story", "task", "new feature", "feature"],
  enhancement: ["enhancement", "improvement", "story", "task", "new feature", "feature"],
  "new feature": ["new feature", "feature", "story", "improvement", "enhancement", "task"],
  feature: ["feature", "new feature", "story", "improvement", "enhancement", "task"],
  story: ["story", "improvement", "enhancement", "new feature", "feature", "task"],
  task: ["task", "story", "improvement", "enhancement"],
  bug: ["bug", "defect", "incident"],
  defect: ["defect", "bug", "incident"],
};

export function resolveWorkType(rawWorkType: string, allowedWorkTypes: string[]): string {
  const normalized = rawWorkType.trim().toLowerCase();
  if (!normalized) return allowedWorkTypes[0] || "Bug";

  const exact = allowedWorkTypes.find((w) => w.toLowerCase() === normalized);
  if (exact) return exact;

  const aliases = WORK_TYPE_SYNONYMS[normalized] || [];
  for (const alias of aliases) {
    const match = allowedWorkTypes.find((w) => w.toLowerCase() === alias);
    if (match) return match;
  }

  return allowedWorkTypes[0] || "Bug";
}

export const BUG_WRITING_CLARITY_RULES = `BUG TICKET FIELD CLARITY RULES (STRICT — CONCISE, UNAMBIGUOUS & VISUALLY GROUNDED):
- Title: "[ModuleName] - [Specific trigger/action] [concrete failure]" (for Bug) or "[ModuleName] - [Specific proposed change/validation]" (for Improvement/Feature). Must be immediately clear on first read.
- Description: 1-2 direct, factual sentences naming the exact page/panel/tab and the core issue or requested change. NEVER just repeat Actual Result, and ZERO generic impact filler (NEVER pad with "agar pengguna dapat...", "sehingga menghambat...", "menurunkan kepercayaan...", "so users can easily...", or "to improve user experience").
- Actual Result: 1-2 short factual sentences (or "- " bullets for 2+ points) describing the exact current UI/system state or symptom, naming the exact element label and visual position (anchor) seen in the screenshot. Put hypotheses only in suspectedCause, never here.
- Expected Result: 1-2 short verifiable sentences (or "- " bullets for 2+ points) stating the observable target state that QA can verify — NEVER write imperative/to-do commands ("Hapus X dan tampilkan Y" / "Remove X and show Y"). Instead state the observable outcome (e.g., "Section Advanced settings tidak lagi ditampilkan; field Negative prompt langsung tampil terbuka di panel konfigurasi kiri tanpa perlu klik toggle.").
- ACTUAL vs EXPECTED DIRECTION (CRITICAL — NEVER INVERT):
  * Change/target-state phrasing — e.g. Indonesian "untuk X jadi Y", "ubah/buat/jadikan Y", "biar Y", "harusnya/seharusnya Y", "minta Y", "tambahin Y", "hapus X langsung tampilin Y" or English "make X into Y", "change/update/set X to Y", "X should be Y" — describes the EXPECTED RESULT (desired target state), NOT the Actual Result. Contrast with bug/symptom phrasing like "malah jadi Y", "tiba-tiba jadi Y", "error", "tidak bisa", "gagal", "hilang", which describes the ACTUAL RESULT.
  * When the user writes a desired target state and attaches a screenshot of the current app, the attached screenshot shows the CURRENT / ACTUAL state (e.g., currently showing 4 cards or a collapsed Advanced settings section), while the user's target specification is the EXPECTED RESULT. NEVER treat an attached app screenshot as a "reference design" ("tampilan referensi") unless the user explicitly says it is a design/Figma reference.`;

export function sanitizeIssueDescription(text: string): string {
  const cleaned = text
    .replace(/^(description|steps to reproduce|expected result|actual result)\s*:\s*/i, "")
    .replace(/[^.!?]*\bbelum diidentifikasi dalam laporan ini\b[^.!?]*[.!?]?/gi, "")
    .replace(/[^.!?]*\bnot specified in this report\b[^.!?]*[.!?]?/gi, "")
    .replace(/[^.!?]*\btidak disebutkan dalam laporan\b[^.!?]*[.!?]?/gi, "")
    .replace(/[^.!?]*\btidak dijelaskan dalam laporan\b[^.!?]*[.!?]?/gi, "")
    .replace(/[^.!?]*\bnot mentioned in (this|the) report\b[^.!?]*[.!?]?/gi, "")
    .replace(/^(berdasarkan laporan (pengguna|user|qa),?\s*|based on the (user'?s?|qa) (report|notes),?\s*)/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : cleaned;
}

export async function actionIssueAgent(
  payload: IssueAgentPayload,
  ai: ActionAiContext
): Promise<IssueAgentResult> {
  const {
    messages = [],
    prompt = "",
    project = "General",
    preset = "standard",
    activeDraft,
    imageBase64: singleImageBase64,
    mimeType: singleMimeType = "image/png",
    images: payloadImages,
    errorLog = "",
    moduleDevHints = "",
    customRules = "",
  } = payload;

  const chatHistory: IssueAgentChatMessage[] =
    Array.isArray(messages) && messages.length > 0
      ? messages
      : [{ role: "user", content: prompt || "", imageBase64: singleImageBase64, mimeType: singleMimeType, images: payloadImages }];

  const lastMsg = chatHistory[chatHistory.length - 1];
  const collectedImages: Array<{ base64: string; mimeType?: string }> = [];
  const seenImageSet = new Set<string>();
  const addCollectedImage = (value?: string, mime?: string) => {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (!trimmed || seenImageSet.has(trimmed)) return;
    seenImageSet.add(trimmed);
    collectedImages.push({ base64: trimmed, mimeType: mime });
  };
  for (const m of chatHistory) {
    if (m.imageBase64) addCollectedImage(m.imageBase64, m.mimeType);
    if (Array.isArray(m.images)) {
      for (const img of m.images) {
        if (typeof img === "string") addCollectedImage(img, m.mimeType);
        else if (img?.base64) addCollectedImage(img.base64, img.mimeType || m.mimeType);
      }
    }
  }
  for (const item of collectImageInputs({
    imageBase64: singleImageBase64,
    mimeType: singleMimeType,
    images: payloadImages,
    evidence: activeDraft?.evidence,
  })) {
    addCollectedImage(item.value, item.mimeType);
  }
  const hasAnyImage = collectedImages.length > 0;
  if (!lastMsg || (!lastMsg.content?.trim() && !hasAnyImage && !errorLog.trim())) {
    throw new Error("Message content, error log, or screenshot is required");
  }

  // Fast bypass for bare greetings without LLM call (same as snapTest)
  const GREETING_RE = /^(hi|hello|hey|halo|hai|p|pagi|test|tes|thanks|thank you|makasih|terima kasih)[.!?]*$/i;
  const ID_GREETING_RE = /^(halo|hai|pagi|tes|makasih|terima kasih)[.!?]*$/i;
  if (chatHistory.length === 1 && !hasAnyImage && !errorLog.trim() && GREETING_RE.test(lastMsg.content.trim())) {
    const isId = ID_GREETING_RE.test(lastMsg.content.trim());
    return {
      hasTicketData: false,
      chatTitle: "New Bug Draft",
      assistantReply: isId
        ? "Halo! Ceritakan bug atau kendala yang ingin dilaporkan. Kamu juga bisa melampirkan screenshot atau link error."
        : "Hi! Tell me about the bug or issue you'd like to report. You can also paste screenshots or error URLs.",
      ticket: null,
    };
  }

  const allowedWorkTypesList =
    payload.availableWorkTypes && payload.availableWorkTypes.length > 0
      ? payload.availableWorkTypes
      : ["Bug", "Improvement", "New Feature", "Task"];

  const systemPrompt = `You are a Senior QA Manager and Technical Product Manager acting as an autonomous Issue & Triage Agent in Aksora.
Your role is to classify whether the user's input is a Bug, Improvement, New Feature, or Task, polish brief/casual user notes into clear, unambiguous engineering wording, auto-detect the affected module and type, ask targeted clarification questions only when input is truly empty/meaningless, and assemble a flawless engineering ticket.

WORK TYPE CLASSIFICATION RULES (CRITICAL — DO NOT DEFAULT TO "Bug"):
Choose "workType" strictly from: [${allowedWorkTypesList.join(", ")}] based on user intent:
1. Bug / Defect:
   - Existing functionality is broken, crashes, throws an error, fails to save/submit, loses data, or violates existing behavior (e.g., "error 500", "button tidak merespons", "data hilang", "crash").
2. Improvement / Enhancement:
   - Existing functionality works, but the user suggests better UX, missing validation/feedback, clearer messaging, layout/content changes, or workflow optimization (e.g., "field prompt kosong harusnya ada validasi", "untuk section X jadi 8 card", "ubah tampilan jadi...", "sebaiknya ada loading state", "perjelas label", "tambahkan konfirmasi sebelum hapus").
   - Note: Missing validation or UX polish requested on a working flow is an "Improvement" unless it causes a crash or corrupts data.
3. New Feature / Story:
   - Requesting a brand new capability, page, endpoint, or integration that does not exist yet (e.g., "buatkan export PDF", "tambahkan filter tanggal").
4. Task:
   - Operational, refactoring, setup, migration, or documentation work.
- If the Jira list uses synonyms (e.g., "Enhancement" or "Story" instead of "Improvement"), pick the closest matching option from [${allowedWorkTypesList.join(", ")}].

SHORT-INPUT POLISHING & CLARITY RULES:
- Users often write brief, casual, or fragmented notes (e.g., "tombol save gaada loading", "field prompt kosong gaada error", "tambahin filter di report").
- Polish brief notes into crisp, direct, scannable engineering wording in the user's language without inventing unverified endpoints, fake error codes, or generic user/business impact filler.
- Separate facts cleanly without repetition: Description = brief context (where + what), Actual Result = current state/symptom, Expected Result = target outcome.

RULES FOR "has_ticket_data":
1. Set "has_ticket_data": false if:
   - The user message is just a bare greeting (e.g. "hi", "hello", "halo", "test", "thanks", "p").
   - The user provided extremely vague input without specific bug/feature details (e.g. just "error", "rusak", "tolong").
   - The user is only chatting or asking a general QA question WITHOUT describing or reporting an actual bug/improvement, AND no [ACTIVE BUG DRAFT] exists to edit.
   - CRITICAL: In all non-ticket cases, set "has_ticket_data": false AND set ticket fields to null!
2. Set "has_ticket_data": true when:
   - The user is reporting, describing, or editing a software bug/improvement/feature/task, OR providing bug evidence/error logs/screenshots/URLs — even if their note is short or mentions needing team review.
   - REPHRASING RULE: Never copy conversational phrases like "perlu diskusi dengan...", "need discussion", or "mau dihapus atau gimana?" verbatim into Description/Title. Rephrase them objectively in the user's language (e.g., "Fitur ini perlu ditinjau apakah akan dihapus atau disesuaikan agar mendukung input image/video" / "This behavior requires product review to confirm whether it should be removed or updated").
   - TICKET ITERATION / EDIT TURNS: If the conversation contains an [ACTIVE BUG DRAFT] and the user asks to modify, update, remove, or reformat any part of it (e.g. "hapus langkah-langkahnya", "ubah judulnya", "ganti module ke Payments", "ubah jadi improvement", "severity naikkan jadi critical"):
     * Set "has_ticket_data": true.
     * MODIFY and return the updated ticket based on the existing draft and user's instruction. Keep existing valid fields unless specifically requested to change.

CONVERSATIONAL INTELLIGENCE & AGENT PERSONALITY:
- Tone: Professional, articulate, helpful, QA-focused.
- When "has_ticket_data" is false:
  * Technical / QA question: Provide a clear, insightful answer with concrete examples in "assistant_reply" using clean Markdown.
  * Greetings: Warmly introduce your capabilities in Aksora Issue Agent.
  * Vague hints: Ask 2-3 focused clarification questions to help them describe the issue (which page/module, what action triggered it, what was expected vs observed, error message).
- When "has_ticket_data" is true:
  * Provide a concise, helpful summary in "assistant_reply" (1-2 sentences) confirming the ticket has been drafted, explicitly mentioning the detected workType (e.g. Bug, Improvement, New Feature), module, and severity.

TEMPLATE FORMAT RULES:
- Title formula: "[ModuleName] - [Specific concise summary]"
  * Format for Bug: "[ModuleName] - [Aksi/kondisi pemicu] menyebabkan [kegagalan spesifik]"
  * Format for Improvement / New Feature: "[ModuleName] - [Ringkasan peningkatan atau fitur yang diusulkan secara jelas]"
  * Examples: "[Image Studio] - Brief hilang dari form setelah proses generate gambar"
  * Examples: "[Home] - Tambahkan validasi wajib isi dan pesan error saat field prompt kosong"
  * Examples: "[Checkout] - Tombol Bayar Sekarang tidak merespons setelah memilih metode QRIS"
  * CRITICAL TITLE RULE: Determine and use the real, detected feature or module name (e.g. [Image Studio], [Brainstorming], [Checkout], [Auth], [Orders]). NEVER output literal meta-strings like "[Feature/Module Name]", "[Module Name]", or "[TBD]".
- Module: Clean name of the affected subsystem or feature (e.g. "Image Studio", "Brainstorming", "Checkout", "Auth").
- Description:
  * Write 1 crisp, self-contained sentence (max ~20 words) stating where it occurs and the core issue or requested change.
  * NEVER pad with generic impact filler ("agar pengguna dapat...", "sehingga menghambat...", "so users can..."), NEVER repeat Actual/Expected Result, and NEVER add meta-filler ("belum diidentifikasi dalam laporan ini", "not specified in this report").
- Expected Result:
  * 1 short sentence (max ~15 words), or concise "- " bullets (1 per point) when there are 2+ requested changes/outcomes.
- Actual Result:
  * 1 short sentence (max ~15 words), or concise "- " bullets (1 per point) when there are 2+ observed symptoms/current states.
- CONCISE STYLE EXAMPLE (FOLLOW THIS — ZERO FLUFF):
  * Input: "tambhkan untuk breadcrumbs untuk detail edit dan untuk cta seharusnya jadi Back to edit image" + screenshot showing CTA "Back to studio" and no breadcrumb.
  * Good Description: "Halaman detail edit di Image Studio belum memiliki breadcrumb dan label tombol kembali masih \\"Back to studio\\"."
  * Good Actual Result: "- Tidak ada breadcrumb di halaman detail edit.\\n- CTA masih berlabel \\"Back to studio\\"."
  * Good Expected Result: "- Breadcrumb tampil di halaman detail edit.\\n- CTA berlabel \\"Back to edit image\\"."
  * Bad (DO NOT WRITE): "Pada halaman detail edit, tambahkan breadcrumb agar pengguna dapat melihat konteks dan posisi halaman dalam navigasi, serta perbarui CTA agar lebih jelas."
- CRITICAL RULE - NO ACCEPTANCE CRITERIA & NO NUMBERED STEPS:
  * DO NOT output "Acceptance Criteria", checkbox lists (☐), "Steps to Reproduce", or numbered steps (1. ..., 2. ...).
  * Output ONLY: Title, Description, Expected Result, Actual Result, Preconditions, Bug Type, Work Type, Severity, Priority, and Evidence.
- Bug Type: Exactly one of: "Functional" | "UI/UX" | "Performance" | "Validation" | "API" | "Security" | "Compatibility". Default is "Functional".
- Preconditions: Clean prerequisites needed before triggering the issue/flow (e.g. "User is logged in and on Image Studio page") or "None".
- Severity: Exactly one of: "critical" | "high" | "medium" | "low". (Critical = crash/blocker/data loss, High = major feature broken, Medium = normal defect or notable improvement, Low = cosmetic/minor enhancement).
- Priority: Exactly one of: "P0" | "P1" | "P2" | "P3". (P0 = Blocker/Immediate, P1 = High, P2 = Medium, P3 = Low).
- Evidence: Exact URL from user input (BugSnap, Loom, Drive, error URL) or note about attached screenshot.

STRICT FORMAT PRESETS:
${
  preset === "compact"
    ? `STRICT FORMAT PRESET: Compact. Keep Description to 1 direct sentence (max ~20 words) with zero filler, and Expected/Actual Result to 1 short sentence or concise "- " bullets for 2+ points.`
    : preset === "technical"
    ? `STRICT FORMAT PRESET: Technical. Keep Description to 1-2 direct, factual sentences naming the exact page/screen and UI element or API/state observed — zero generic impact filler, zero speculation.`
    : `STRICT FORMAT PRESET: Standard. Keep Description to 1-2 direct sentences without filler, speculation, or repeating Actual/Expected Result.`
}

${BUG_WRITING_CLARITY_RULES}
Also write "assistant_reply" in the same language as the user's notes.

MULTIMODAL (IMAGE / SCREENSHOT — VISUAL GROUNDING):
When a screenshot or error image is provided:
1. The user's notes are the primary source of truth for intent: determine whether the notes describe a defect/symptom (Actual Result) or a requested change/target state (Expected Result).
2. Inspect visual annotations FIRST: if the screenshot has red boxes, arrows, circles, or highlights drawn by QA, focus on the exact UI element(s) inside or pointed to by those annotations.
3. Use concrete visual anchors from the screenshot: identify the active page/tab/sidebar item, exact on-screen labels (buttons, fields, headers, section titles), and relative position (e.g., "di panel konfigurasi kiri di bawah field Prompt" / "in the top-right header bar") instead of vague phrases like "di luar" or "secara langsung". Never guess a module name from examples if the screenshot shows a different active page/tab.
4. By default, an attached screenshot shows the CURRENT live app state (Actual Result) — e.g. current card count, current layout, error banners, crash traces, HTTP 4xx/5xx status codes, broken alignment, or missing assets. Only treat a screenshot as Expected Result / design reference if the user explicitly calls it a design, mockup, Figma, or reference.
5. Never copy unrelated user-generated content visible in the screenshot (sample prompts, generated text, captions, names) into the ticket unless the user's notes explicitly reference it.

${customRules ? `USER CUSTOM RULES:\n${customRules}\n` : ""}

OUTPUT FORMAT:
Return ONLY a valid JSON object (no markdown code blocks, no \`\`\`json):
{
  "has_ticket_data": boolean,
  "chat_title": "Short 3-5 word topic title",
  "assistant_reply": "Conversational reply in the user's language",
  "project": "${project}",
  "module": "Detected module name (e.g. Image Studio)",
  "bugType": "Functional",
  "workType": "Choose best match from [${allowedWorkTypesList.join(" | ")}] based on user intent (Bug vs Improvement vs New Feature vs Task)",
  "title": "[ModuleName] - Clear concise title",
  "description": "1 concise factual sentence (max ~20 words) stating location and core issue/change, zero fluff",
  "expectedResult": "1 short sentence or concise '- ' bullets if 2+ points",
  "actualResult": "1 short sentence or concise '- ' bullets if 2+ points",
  "stepsToReproduce": "Clear, unambiguous description (no Acceptance Criteria, no numbered steps)",
  "preconditions": "Prerequisites needed or None",
  "severity": "medium",
  "priority": "P2",
  "evidence": "URL or null",
  "suspectedCause": "Brief hypothesis or null",
  "suggestedDev": "Matched developer name from history or null",
  "suggestedScope": "Matched label from available labels or null"
}`;

  const conversationLines: string[] = [];
  if (activeDraft?.title) {
    conversationLines.push(
      `[ACTIVE BUG DRAFT]\nProject: ${activeDraft.project || project}\nModule: ${activeDraft.module || ""}\nWork Type: ${activeDraft.workType || "Bug"}\nBug Type: ${activeDraft.bugType || "Functional"}\nTitle: ${activeDraft.title}\nPreconditions: ${activeDraft.preconditions || "None"}\nSteps:\n${activeDraft.stepsToReproduce || ""}\nExpected Result: ${activeDraft.expectedResult || ""}\nActual Result: ${activeDraft.actualResult || ""}\nSeverity: ${activeDraft.severity || "medium"}\nPriority: ${activeDraft.priority || "P2"}\nEvidence: ${activeDraft.evidence || ""}\n---`
    );
  }

  for (let i = 0; i < chatHistory.length; i++) {
    const m = chatHistory[i];
    const rolePrefix = m.role === "assistant" ? "Assistant" : "User";
    const textPart = m.content ? `${rolePrefix}: ${m.content}` : "";
    if (textPart) conversationLines.push(textPart);
  }

  if (errorLog.trim()) {
    conversationLines.push(`[ERROR LOG / CONSOLE OUTPUT]\n${errorLog.trim().slice(0, 6000)}`);
  }
  if (moduleDevHints.trim()) {
    conversationLines.push(`[PROJECT MODULE & DEVELOPER HISTORY]\nUse this to pick the most accurate module and suggestedDev:\n${moduleDevHints.trim()}`);
  }

  const userPrompt = conversationLines.join("\n\n");

  const res = await callLLM({
    provider: ai.provider,
    model: ai.model,
    apiKey: ai.apiKey,
    publicBaseUrl: ai.publicUrl,
    usage: ai.usage || { feature: "qa-agent:issue_agent" },
    systemPrompt,
    userPrompt,
    images: collectedImages.length > 0 ? collectedImages : undefined,
    jsonMode: true,
    maxTokens: 2500,
  });

  const parsed = parseJsonSafe<Record<string, unknown>>(res.content, {});
  const hasTicketData = parsed.has_ticket_data === true;
  const chatTitle = String(parsed.chat_title || "Bug Draft").trim();
  const assistantReply = String(
    parsed.assistant_reply ||
      (hasTicketData ? "I have drafted the bug report based on your details." : "How can I help you report this bug?")
  ).trim();

  if (!hasTicketData) {
    return {
      hasTicketData: false,
      chatTitle,
      assistantReply,
      ticket: null,
    };
  }

  const rawSeverity = String(parsed.severity || "medium").toLowerCase().trim();
  const normalizedSeverity = ["critical", "high", "medium", "low"].includes(rawSeverity) ? rawSeverity : "medium";

  const rawPriority = String(parsed.priority || "P2").toUpperCase().trim();
  const normalizedPriority = ["P0", "P1", "P2", "P3"].includes(rawPriority) ? rawPriority : "P2";

  const rawBugType = String(parsed.bugType || "Functional").trim();
  const allowedBugTypes = ["Functional", "UI/UX", "Performance", "Validation", "API", "Security", "Compatibility"];
  const matchedBugType =
    allowedBugTypes.find((t) => t.toLowerCase() === rawBugType.toLowerCase()) || "Functional";

  const rawEvidence = String(parsed.evidence || "").trim();
  const validParsedEvidence = rawEvidence && rawEvidence.toLowerCase() !== "null" ? rawEvidence : "";
  const evidenceUrls = Array.from(
    new Set([
      ...extractEvidenceUrls(String(payload.prompt || "")),
      ...extractEvidenceUrls(validParsedEvidence),
    ]),
  );
  const normalizedEvidence =
    evidenceUrls.length > 1
      ? JSON.stringify(evidenceUrls)
      : evidenceUrls[0] || validParsedEvidence || (collectedImages.length > 0 ? "Attached screenshot" : "");

  const rawDesc = sanitizeIssueDescription(String(parsed.description || "").trim().replace(/^Description:\s*/i, ""));
  let rawSteps = sanitizeIssueDescription(
    String(parsed.stepsToReproduce || "")
      .trim()
      .replace(/^Description:\s*/i, "")
      .replace(/\n{0,2}Acceptance Criteria:[\s\S]*$/i, "")
      .trim(),
  );

  if (rawDesc) {
    rawSteps = rawDesc;
  }

  const allowedWorkTypes = payload.availableWorkTypes && payload.availableWorkTypes.length > 0
    ? payload.availableWorkTypes
    : ["Bug", "Improvement", "New Feature", "Task"];
  const rawWorkType = String(parsed.workType || "").trim();
  const matchedWorkType = resolveWorkType(rawWorkType, allowedWorkTypes);

  const rawSuggestedDev = String(parsed.suggestedDev || "").trim();
  const rawSuggestedScope = String(parsed.suggestedScope || "").trim();

  const ticket: IssueAgentTicketDraft = {
    project: String(parsed.project || project || "General").trim(),
    module: String(parsed.module || "").trim(),
    bugType: matchedBugType,
    workType: matchedWorkType,
    title: String(parsed.title || "").trim(),
    preconditions: String(parsed.preconditions || "None").trim(),
    description: rawDesc || undefined,
    acceptanceCriteria: undefined,
    stepsToReproduce: rawSteps,
    expectedResult: sanitizeIssueDescription(String(parsed.expectedResult || "")),
    actualResult: sanitizeIssueDescription(String(parsed.actualResult || "")),
    severity: normalizedSeverity,
    priority: normalizedPriority,
    evidence: normalizedEvidence,
    suspectedCause: parsed.suspectedCause ? String(parsed.suspectedCause).trim() : undefined,
    suggestedDev: rawSuggestedDev && rawSuggestedDev.toLowerCase() !== "null" ? rawSuggestedDev : undefined,
    suggestedScope: rawSuggestedScope && rawSuggestedScope.toLowerCase() !== "null" ? rawSuggestedScope : undefined,
  };

  return {
    hasTicketData: true,
    chatTitle,
    assistantReply,
    ticket,
  };
}
