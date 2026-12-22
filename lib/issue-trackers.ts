import { z } from "zod";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/vault-crypto";
import { validateOutboundUrlAsync } from "@/lib/ssrf-guard";
import { isManagementAdmin, normalizeRole } from "@/lib/roles";
import { buildEvidenceFilename, parseEvidenceValue } from "@/lib/utils";

export const TRACKER_KINDS = ["jira", "trello", "lark", "github"] as const;
export type TrackerKind = (typeof TRACKER_KINDS)[number];

function normalizeJiraHost(value: string): string {
  const trimmed = value.trim();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withProto).host || trimmed;
  } catch {
    return trimmed.replace(/^https?:\/\//i, "").split("/")[0] || trimmed;
  }
}

function normalizeTrelloBoardId(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/trello\.com\/b\/([a-zA-Z0-9]+)/i);
  return match ? match[1] : trimmed;
}

function normalizeLarkBaseToken(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/\/base\/([a-zA-Z0-9]+)/i);
  return match ? match[1] : trimmed;
}

function normalizeLarkTableId(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/[?&]table=(tbl[a-zA-Z0-9]+)/i);
  return match ? match[1] : trimmed;
}

export const trackerConfigSchemas = {
  jira: z.object({
    host: z.string().trim().min(1).transform(normalizeJiraHost),
    email: z.string().trim().email(),
    projectKey: z.string().trim().min(1).transform((v) => v.toUpperCase()),
    issueType: z.string().trim().min(1).default("Bug"),
  }),
  trello: z.object({
    boardId: z.string().trim().min(1).transform(normalizeTrelloBoardId),
    listId: z.string().trim().min(1),
    apiKey: z.string().trim().min(1),
  }),
  lark: z.object({
    appId: z.string().trim().min(1),
    baseToken: z.string().trim().min(1).transform(normalizeLarkBaseToken),
    tableId: z.string().trim().min(1).transform(normalizeLarkTableId),
  }),
  github: z.object({
    owner: z.string().trim().min(1),
    repo: z.string().trim().min(1),
  }),
} as const;

export type TrackerRow = {
  id: number;
  workspaceId: number | null;
  kind: string;
  name: string;
  config: string;
  secretEncrypted: string;
  enabled: number;
  createdAt?: string;
  updatedAt?: string;
};

export type TicketBug = {
  id: number;
  publicToken?: string;
  title: string;
  project?: string;
  module?: string;
  severity?: string;
  priority?: string;
  preconditions?: string;
  stepsToReproduce?: string;
  expectedResult?: string;
  actualResult?: string;
  evidence?: string;
};

export type TicketResult = { key: string; url: string };

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://aksora.akusaraproject.my.id").replace(/\/+$/, "");

export function bugDeepLink(bug: TicketBug) {
  return `${APP_URL}/bugs?view=${encodeURIComponent(bug.publicToken || String(bug.id))}`;
}

/** Public projection: never includes the encrypted secret. */
export function toPublicTracker(row: TrackerRow) {
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(row.config || "{}");
  } catch {
    config = {};
  }
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    config,
    enabled: Boolean(row.enabled),
    hasSecret: Boolean(row.secretEncrypted),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function getTracker(id: number, andWhere: string, params: (string | number)[]) {
  return db.get<TrackerRow>(
    `SELECT * FROM "IssueTracker" WHERE "id" = ? AND "deletedAt" IS NULL${andWhere}`,
    [id, ...params],
  );
}

export type CreateTicketOptions = {
  runUrl?: string;
  environment?: string;
  scope?: string;
  assignee?: string;
  assigneeName?: string;
  issueType?: string;
  labels?: string[];
};

export function mapJiraPriority(priority?: string | null, severity?: string | null): string {
  const p = String(priority || "").trim().toUpperCase();
  if (p === "P0") return "Highest";
  if (p === "P1") return "High";
  if (p === "P2") return "Medium";
  if (p === "P3") return "Low";
  const s = String(severity || "").trim().toLowerCase();
  if (s === "critical") return "Highest";
  if (s === "high") return "High";
  if (s === "low") return "Low";
  return "Medium";
}

function extractEvidenceLinks(evidence?: string): string[] {
  const { links } = parseEvidenceValue(evidence);
  return links.filter((l) => {
    const clean = l.trim();
    if (!clean) return false;
    // Skip placeholder text injected when only screenshots exist
    return clean.toLowerCase() !== "attached screenshot";
  });
}

function bugDescriptionSections(bug: TicketBug): [string, string][] {
  const sections: [string, string][] = [
    ["Preconditions", bug.preconditions || "-"],
    ["Expected result", bug.expectedResult || "-"],
    ["Actual result", bug.actualResult || "-"],
  ];
  const links = extractEvidenceLinks(bug.evidence);
  if (links.length > 0) {
    sections.push(["Evidence links", links.join("\n")]);
  }
  return sections;
}

export function bugPlainText(bug: TicketBug, runUrl?: string) {
  const parts: string[] = [];
  const desc = String(bug.stepsToReproduce || "").trim();
  if (desc) parts.push(desc);
  for (const [label, value] of bugDescriptionSections(bug)) {
    parts.push(`${label}:\n${value}`);
  }
  parts.push(`View in Aksora: ${bugDeepLink(bug)}`);
  if (runUrl) parts.push(`Test run: ${runUrl}`);
  return parts.join("\n\n");
}

function adfParagraph(text: string, link?: string, strong = false) {
  if (link) {
    const marks: unknown[] = [{ type: "link", attrs: { href: link } }];
    if (strong) marks.push({ type: "strong" });
    return {
      type: "paragraph",
      content: [{ type: "text", text, marks }],
    };
  }
  const urlRe = /(https?:\/\/[^\s<>]+)/gi;
  const parts = text.split(urlRe);
  const content: unknown[] = [];
  for (const part of parts) {
    if (!part) continue;
    const isUrl = /^https?:\/\/[^\s<>]+$/i.test(part);
    const marks: unknown[] = [];
    if (isUrl) marks.push({ type: "link", attrs: { href: part } });
    if (strong) marks.push({ type: "strong" });
    content.push({ type: "text", text: part, ...(marks.length > 0 ? { marks } : {}) });
  }
  return {
    type: "paragraph",
    content: content.length > 0 ? content : [{ type: "text", text }],
  };
}

/** Jira Cloud requires Atlassian Document Format for v3 descriptions. */
export function bugAdf(bug: TicketBug, runUrl?: string) {
  const content: unknown[] = [];
  const descLines = String(bug.stepsToReproduce || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of descLines) {
    content.push(adfParagraph(line, undefined, true));
  }

  for (const [label, value] of bugDescriptionSections(bug)) {
    content.push({ type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: label }] });
    for (const line of String(value).split("\n")) {
      if (line.trim()) content.push(adfParagraph(line));
    }
  }
  content.push(adfParagraph("View in Aksora", bugDeepLink(bug)));
  if (runUrl) content.push(adfParagraph("Test run", runUrl));
  return { type: "doc", version: 1, content };
}

export async function jiraOrigin(host: string) {
  const raw = /^https?:\/\//i.test(host) ? host : `https://${host}`;
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("Jira host must use HTTPS.");
  const error = await validateOutboundUrlAsync(url.origin);
  if (error) throw new Error(error);
  return url.origin;
}

export async function readError(res: Response, label: string) {
  const text = await res.text().catch(() => "");
  return new Error(`${label} returned HTTP ${res.status}${text ? `: ${text.slice(0, 300)}` : ""}`);
}

export async function larkTenantToken(appId: string, appSecret: string) {
  const res = await fetch("https://open.larksuite.com/open-apis/auth/v3/tenant_access_token/internal", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });
  const json = (await res.json().catch(() => ({}))) as { code?: number; msg?: string; tenant_access_token?: string };
  if (!res.ok || json.code !== 0 || !json.tenant_access_token) {
    throw new Error(`Lark auth failed: ${json.msg || `HTTP ${res.status}`}`);
  }
  return json.tenant_access_token;
}

export function parseConfig<K extends TrackerKind>(tracker: TrackerRow, kind: K) {
  return trackerConfigSchemas[kind].parse(JSON.parse(tracker.config || "{}")) as z.infer<(typeof trackerConfigSchemas)[K]>;
}

export function secretOf(tracker: TrackerRow) {
  if (!tracker.secretEncrypted) throw new Error("This tracker has no API token saved.");
  return decryptSecret(tracker.secretEncrypted);
}

function parseDataImage(
  evidence?: string,
  index = 0,
  title?: string,
): { buffer: Buffer; mimeType: string; filename: string } | null {
  if (!evidence || !evidence.startsWith("data:image/")) return null;
  const match = evidence.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1];
  const ext = mimeType.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "webp";
  return {
    buffer: Buffer.from(match[2], "base64"),
    mimeType,
    filename: buildEvidenceFilename(ext, { title, index }),
  };
}

function parseEvidenceTokens(evidence?: string): string[] {
  const raw = String(evidence ?? "").trim();
  if (!raw) return [];
  if (raw.startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v ?? "").trim()).filter(Boolean).slice(0, 5);
      }
    } catch {
      // Fall through to single/newline parsing
    }
  }
  if (raw.startsWith("data:image/")) return [raw];
  return raw
    .split(/[\n,]+/)
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 5);
}

async function resolveEvidenceImages(
  evidence?: string,
  title?: string,
): Promise<Array<{ buffer: Buffer; mimeType: string; filename: string }>> {
  const tokens = parseEvidenceTokens(evidence);
  const results: Array<{ buffer: Buffer; mimeType: string; filename: string }> = [];

  for (const [idx, token] of tokens.entries()) {
    const inline = parseDataImage(token, idx, title);
    if (inline) {
      results.push(inline);
      continue;
    }
    if (!/^https:\/\//i.test(token)) continue;
    try {
      const ssrfErr = await validateOutboundUrlAsync(token);
      if (ssrfErr) continue;
      const res = await fetch(token, { redirect: "error", signal: AbortSignal.timeout(10000) });
      if (!res.ok) continue;
      const contentType = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() || "";
      const urlPath = new URL(token).pathname;
      const extMatch = urlPath.match(/\.(png|jpe?g|webp|gif)$/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : contentType.startsWith("image/") ? contentType.split("/")[1].replace(/[^a-z0-9]/gi, "") : "";
      if (!contentType.startsWith("image/") && !extMatch) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > 10 * 1024 * 1024) continue;
      const mimeType = contentType.startsWith("image/") ? contentType : `image/${ext === "jpg" ? "jpeg" : ext || "webp"}`;
      results.push({
        buffer: buf,
        mimeType,
        filename: buildEvidenceFilename(ext || "webp", { title, index: idx }),
      });
    } catch {
      // Skip unreachable evidence URL without failing ticket creation
    }
  }
  return results;
}

export async function attachEvidenceToJira(
  origin: string,
  issueKey: string,
  authHeader: string,
  evidence?: string,
  title?: string,
  options?: { skipExistingByCount?: boolean },
) {
  const images = await resolveEvidenceImages(evidence, title);
  if (images.length === 0) return;

  let startIndex = 0;
  if (options?.skipExistingByCount) {
    try {
      const checkRes = await fetch(
        `${origin}/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=attachment`,
        {
          headers: { Authorization: authHeader, Accept: "application/json" },
          redirect: "error",
        },
      );
      if (checkRes.ok) {
        const checkJson = (await checkRes.json()) as { fields?: { attachment?: unknown[] } };
        const existingCount = Array.isArray(checkJson.fields?.attachment) ? checkJson.fields.attachment.length : 0;
        if (existingCount >= images.length) return;
        startIndex = existingCount;
      }
    } catch {
      // Proceed best-effort
    }
  }

  for (const img of images.slice(startIndex)) {
    try {
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(img.buffer)], { type: img.mimeType }), img.filename);
      await fetch(`${origin}/rest/api/3/issue/${encodeURIComponent(issueKey)}/attachments`, {
        method: "POST",
        headers: {
          Authorization: authHeader,
          "X-Atlassian-Token": "no-check",
        },
        redirect: "error",
        body: form,
      });
    } catch {
      // Best-effort: never fail ticket creation if attachment upload fails.
    }
  }
}

async function attachEvidenceToTrello(
  cardId: string,
  apiKey: string,
  token: string,
  evidence?: string,
) {
  const images = await resolveEvidenceImages(evidence);
  const img = images[0];
  if (!img) return;
  try {
    const qs = new URLSearchParams({ key: apiKey, token });
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(img.buffer)], { type: img.mimeType }), img.filename);
    form.append("name", img.filename);
    await fetch(`https://api.trello.com/1/cards/${encodeURIComponent(cardId)}/attachments?${qs}`, {
      method: "POST",
      body: form,
    });
  } catch {
    // Best-effort: never fail ticket creation if attachment upload fails.
  }
}

async function uploadEvidenceToLarkDrive(
  token: string,
  baseToken: string,
  evidence?: string,
): Promise<string | null> {
  const images = await resolveEvidenceImages(evidence);
  const img = images[0];
  if (!img) return null;
  try {
    const form = new FormData();
    form.append("file_name", img.filename);
    form.append("parent_type", "bitable_image");
    form.append("parent_node", baseToken);
    form.append("size", String(img.buffer.length));
    form.append("file", new Blob([new Uint8Array(img.buffer)], { type: img.mimeType }), img.filename);
    const res = await fetch("https://open.larksuite.com/open-apis/drive/v1/medias/upload_all", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const json = (await res.json().catch(() => ({}))) as { code?: number; data?: { file_token?: string } };
    if (res.ok && json.code === 0 && json.data?.file_token) {
      return json.data.file_token;
    }
  } catch {
    // Best-effort: never fail record creation if media upload fails.
  }
  return null;
}

async function rankJiraIssueToTop(
  origin: string,
  projectKey: string,
  authHeader: string,
  issueKey: string,
): Promise<void> {
  try {
    const jql = `project = "${projectKey.replace(/"/g, "")}" AND statusCategory = "To Do" ORDER BY Rank ASC`;
    const searchRes = await fetch(
      `${origin}/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=2&fields=key`,
      {
        headers: { Authorization: authHeader, Accept: "application/json" },
        redirect: "error",
      },
    );
    if (!searchRes.ok) return;
    const searchJson = (await searchRes.json()) as { issues?: Array<{ key?: string }> };
    const topKey = searchJson.issues?.find((item) => item.key && item.key !== issueKey)?.key;
    if (!topKey) return;

    await fetch(`${origin}/rest/agile/1.0/issue/rank`, {
      method: "PUT",
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      redirect: "error",
      body: JSON.stringify({ issues: [issueKey], rankBeforeIssue: topKey }),
    });
  } catch {
    // Best-effort ranking; do not fail issue creation if board/rank API is unavailable
  }
}

export async function createTicket(tracker: TrackerRow, bug: TicketBug, opts: CreateTicketOptions = {}): Promise<TicketResult> {
  const secret = secretOf(tracker);
  const summary = String(bug.title || "Bug")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 250) || "Bug";

  if (tracker.kind === "jira") {
    const cfg = parseConfig(tracker, "jira");
    const origin = await jiraOrigin(cfg.host);

    const labels: string[] = [];
    if (opts.environment) {
      const cleanEnv = opts.environment.replace(/^[^\w]+/, "").replace(/\s+/g, "-").trim();
      if (cleanEnv) labels.push(cleanEnv);
    }
    if (opts.scope && opts.scope !== "None (Leave empty)") {
      const cleanScope = opts.scope.replace(/^[^\w]+/, "").replace(/\s+/g, "-").trim();
      if (cleanScope) labels.push(cleanScope);
    }
    if (opts.labels && Array.isArray(opts.labels)) {
      for (const l of opts.labels) {
        const c = String(l).replace(/^[^\w]+/, "").replace(/\s+/g, "-").trim();
        if (c && !labels.includes(c)) labels.push(c);
      }
    }

    const fields: Record<string, unknown> = {
      project: { key: cfg.projectKey },
      issuetype: { name: opts.issueType?.trim() || cfg.issueType },
      summary,
      priority: { name: mapJiraPriority(bug.priority, bug.severity) },
      description: bugAdf(bug, opts.runUrl),
    };

    if (labels.length > 0) {
      fields.labels = labels;
    }

    if (opts.assignee && opts.assignee !== "Leave Unassigned") {
      const assign = opts.assignee.trim();
      if (assign.length >= 16 || assign.includes(":")) {
        fields.assignee = { accountId: assign };
      } else {
        fields.assignee = { name: assign };
      }
    }

    let res = await fetch(`${origin}/rest/api/3/issue`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      redirect: "error",
      body: JSON.stringify({ fields }),
    });

    if (!res.ok && (fields.assignee || fields.priority)) {
      // Retry without optional fields if restricted on Jira project screen
      delete fields.assignee;
      delete fields.priority;
      res = await fetch(`${origin}/rest/api/3/issue`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        redirect: "error",
        body: JSON.stringify({ fields }),
      });
    }

    if (!res.ok) throw await readError(res, "Jira");
    const json = (await res.json()) as { key: string };
    const authHeader = `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`;
    await Promise.all([
      attachEvidenceToJira(origin, json.key, authHeader, bug.evidence, bug.title),
      rankJiraIssueToTop(origin, cfg.projectKey, authHeader, json.key),
    ]);
    return { key: json.key, url: `${origin}/browse/${json.key}` };
  }

  if (tracker.kind === "trello") {
    const cfg = parseConfig(tracker, "trello");
    const qs = new URLSearchParams({ key: cfg.apiKey, token: secret, idList: cfg.listId, name: summary, desc: bugPlainText(bug, opts.runUrl), pos: "top" });
    const res = await fetch(`https://api.trello.com/1/cards?${qs}`, { method: "POST", headers: { Accept: "application/json" } });
    if (!res.ok) throw await readError(res, "Trello");
    const json = (await res.json()) as { id: string; shortUrl?: string; url?: string };
    await attachEvidenceToTrello(json.id, cfg.apiKey, secret, bug.evidence);
    return { key: json.id, url: json.shortUrl || json.url || "" };
  }

  if (tracker.kind === "lark") {
    const cfg = parseConfig(tracker, "lark");
    const token = await larkTenantToken(cfg.appId, secret);
    const fileToken = await uploadEvidenceToLarkDrive(token, cfg.baseToken, bug.evidence);
    const larkFields: Record<string, unknown> = {
      Title: summary,
      Description: bugPlainText(bug, opts.runUrl),
    };
    if (fileToken) {
      larkFields.Attachments = [{ file_token: fileToken }];
    }
    const res = await fetch(
      `https://open.larksuite.com/open-apis/bitable/v1/apps/${encodeURIComponent(cfg.baseToken)}/tables/${encodeURIComponent(cfg.tableId)}/records`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
        // shortcut: assumes text columns named "Title" and "Description"; add a field map to config if teams need other names.
        body: JSON.stringify({ fields: larkFields }),
      },
    );
    const json = (await res.json().catch(() => ({}))) as { code?: number; msg?: string; data?: { record?: { record_id?: string } } };
    if (!res.ok || json.code !== 0) throw new Error(`Lark Base: ${json.msg || `HTTP ${res.status}`}`);
    const recordId = json.data?.record?.record_id || "";
    return { key: recordId, url: `https://www.larksuite.com/base/${cfg.baseToken}?table=${cfg.tableId}&record=${recordId}` };
  }

  if (tracker.kind === "github") {
    const cfg = parseConfig(tracker, "github");
    const ghLabels = Array.from(
      new Set(
        [
          opts.issueType ? opts.issueType.trim().toLowerCase() : "bug",
          bug.severity ? bug.severity.toLowerCase() : "",
          opts.environment ? opts.environment.replace(/^[^\w]+/, "").trim().toLowerCase() : "",
          opts.scope && opts.scope !== "None (Leave empty)" ? opts.scope.replace(/^[^\w]+/, "").trim().toLowerCase() : "",
        ].filter(Boolean),
      ),
    );
    const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/issues`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Aksora-QA-Hub",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: summary,
        body: bugPlainText(bug, opts.runUrl),
        labels: ghLabels,
      }),
    });
    if (!res.ok) throw await readError(res, "GitHub");
    const json = (await res.json()) as { number: number; html_url: string };
    return { key: `#${json.number}`, url: json.html_url };
  }

  throw new Error(`Unsupported tracker kind: ${tracker.kind}`);
}

/** Calls a read-only endpoint to confirm the saved credentials work. */
export async function testTracker(tracker: TrackerRow): Promise<string> {
  const secret = secretOf(tracker);

  if (tracker.kind === "jira") {
    const cfg = parseConfig(tracker, "jira");
    const origin = await jiraOrigin(cfg.host);
    const auth = `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`;
    const res = await fetch(`${origin}/rest/api/3/project/${encodeURIComponent(cfg.projectKey)}`, {
      headers: { Authorization: auth, Accept: "application/json" },
      redirect: "error",
    });
    if (!res.ok) throw await readError(res, "Jira");
    const json = (await res.json()) as { name?: string };
    return `Connected to Jira project ${json.name || cfg.projectKey}.`;
  }

  if (tracker.kind === "trello") {
    const cfg = parseConfig(tracker, "trello");
    const qs = new URLSearchParams({ key: cfg.apiKey, token: secret, fields: "name" });
    const res = await fetch(`https://api.trello.com/1/lists/${encodeURIComponent(cfg.listId)}?${qs}`);
    if (!res.ok) throw await readError(res, "Trello");
    const json = (await res.json()) as { name?: string };
    return `Connected to Trello list ${json.name || cfg.listId}.`;
  }

  if (tracker.kind === "lark") {
    const cfg = parseConfig(tracker, "lark");
    const token = await larkTenantToken(cfg.appId, secret);
    const res = await fetch(
      `https://open.larksuite.com/open-apis/bitable/v1/apps/${encodeURIComponent(cfg.baseToken)}/tables/${encodeURIComponent(cfg.tableId)}/fields?page_size=1`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const json = (await res.json().catch(() => ({}))) as { code?: number; msg?: string };
    if (!res.ok || json.code !== 0) throw new Error(`Lark Base: ${json.msg || `HTTP ${res.status}`}`);
    return "Connected to Lark Base table.";
  }

  if (tracker.kind === "github") {
    const cfg = parseConfig(tracker, "github");
    const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`, {
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Aksora-QA-Hub",
      },
    });
    if (!res.ok) throw await readError(res, "GitHub");
    const json = (await res.json()) as { full_name?: string };
    return `Connected to GitHub repository ${json.full_name || `${cfg.owner}/${cfg.repo}`}.`;
  }

  throw new Error(`Unsupported tracker kind: ${tracker.kind}`);
}

export type JiraMember = {
  value: string;
  label: string;
  displayName: string;
  email?: string;
};

/** Fetches assignable users directly from Jira for project or workspace. */
export async function fetchJiraMembers(tracker: TrackerRow): Promise<JiraMember[]> {
  if (tracker.kind !== "jira") return [];
  const secret = secretOf(tracker);
  const cfg = parseConfig(tracker, "jira");
  const origin = await jiraOrigin(cfg.host);
  const auth = `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`;

  try {
    const url = `${origin}/rest/api/3/user/assignable/search?project=${encodeURIComponent(cfg.projectKey)}&maxResults=100`;
    const res = await fetch(url, {
      headers: { Authorization: auth, Accept: "application/json" },
      redirect: "error",
    });

    if (res.ok) {
      const json = (await res.json()) as Array<Record<string, unknown>>;
      if (Array.isArray(json) && json.length > 0) {
        return json
          .filter((u) => u.active !== false && u.accountType !== "app")
          .map((u) => {
            const displayName = String(u.displayName || u.name || "Member").trim();
            const emailAddress = u.emailAddress ? String(u.emailAddress).trim() : "";
            const label = emailAddress && !displayName.includes(emailAddress)
              ? `👤 ${displayName} (${emailAddress})`
              : `👤 ${displayName}`;
            return {
              value: String(u.accountId || u.name || displayName),
              label,
              displayName,
              email: emailAddress,
            };
          });
      }
    }
  } catch {
    // Try fallback search
  }

  try {
    const fallbackUrl = `${origin}/rest/api/3/users/search?maxResults=100`;
    const res = await fetch(fallbackUrl, {
      headers: { Authorization: auth, Accept: "application/json" },
      redirect: "error",
    });
    if (res.ok) {
      const json = (await res.json()) as Array<Record<string, unknown>>;
      if (Array.isArray(json) && json.length > 0) {
        return json
          .filter((u) => u.active !== false && u.accountType !== "app")
          .map((u) => {
            const displayName = String(u.displayName || u.name || "Member").trim();
            const emailAddress = u.emailAddress ? String(u.emailAddress).trim() : "";
            const label = emailAddress && !displayName.includes(emailAddress)
              ? `👤 ${displayName} (${emailAddress})`
              : `👤 ${displayName}`;
            return {
              value: String(u.accountId || u.name || displayName),
              label,
              displayName,
              email: emailAddress,
            };
          });
      }
    }
  } catch {
    // Return empty array
  }

  return [];
}

/** Fetch existing labels from Jira Cloud (`GET /rest/api/3/label`). */
export async function fetchJiraLabels(tracker: TrackerRow): Promise<string[]> {
  if (tracker.kind !== "jira") return [];
  const secret = secretOf(tracker);
  const cfg = parseConfig(tracker, "jira");
  const origin = await jiraOrigin(cfg.host);
  const auth = `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`;

  try {
    const res = await fetch(`${origin}/rest/api/3/label?maxResults=100`, {
      headers: { Authorization: auth, Accept: "application/json" },
      redirect: "error",
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { values?: unknown[] };
    if (!Array.isArray(json.values)) return [];
    const seen = new Set<string>();
    const labels: string[] = [];
    for (const raw of json.values) {
      const val = String(raw ?? "").trim();
      if (!val || seen.has(val.toLowerCase())) continue;
      seen.add(val.toLowerCase());
      labels.push(val);
    }
    return labels.sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

/** Fetch labels from any supported 3rd-party tracker (Jira, GitHub, Trello; Lark returns empty). */
export async function fetchTrackerLabels(tracker: TrackerRow): Promise<string[]> {
  if (tracker.kind === "jira") return fetchJiraLabels(tracker);

  const secret = secretOf(tracker);
  const seen = new Set<string>();
  const addUnique = (items: string[]) => {
    const out: string[] = [];
    for (const raw of items) {
      const val = raw.trim();
      if (!val || seen.has(val.toLowerCase())) continue;
      seen.add(val.toLowerCase());
      out.push(val);
    }
    return out.sort((a, b) => a.localeCompare(b));
  };

  try {
    if (tracker.kind === "github") {
      const cfg = parseConfig(tracker, "github");
      const res = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/labels?per_page=100`,
        {
          headers: {
            Authorization: `Bearer ${secret}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "Aksora-QA-Hub",
          },
        },
      );
      if (!res.ok) return [];
      const json = (await res.json()) as Array<{ name?: string }>;
      return Array.isArray(json) ? addUnique(json.map((l) => String(l.name || ""))) : [];
    }

    if (tracker.kind === "trello") {
      const cfg = parseConfig(tracker, "trello");
      const qs = new URLSearchParams({ key: cfg.apiKey, token: secret, limit: "100" });
      const res = await fetch(`https://api.trello.com/1/boards/${encodeURIComponent(cfg.boardId)}/labels?${qs}`, {
        redirect: "error",
      });
      if (!res.ok) return [];
      const json = (await res.json()) as Array<{ name?: string }>;
      return Array.isArray(json) ? addUnique(json.map((l) => String(l.name || ""))) : [];
    }
  } catch {
    return [];
  }

  return [];
}

/** Fetch available non-subtask work types (issue types) for the configured Jira project. */
export async function fetchJiraIssueTypes(tracker: TrackerRow): Promise<string[]> {
  if (tracker.kind !== "jira") return [];
  const secret = secretOf(tracker);
  const cfg = parseConfig(tracker, "jira");
  const fallback = cfg.issueType ? [cfg.issueType] : ["Bug"];
  try {
    const origin = await jiraOrigin(cfg.host);
    const auth = `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`;
    const res = await fetch(`${origin}/rest/api/3/project/${encodeURIComponent(cfg.projectKey)}`, {
      headers: { Authorization: auth, Accept: "application/json" },
      redirect: "error",
    });
    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      issueTypes?: Array<{ name?: string; subtask?: boolean }>;
    };
    if (!Array.isArray(json.issueTypes)) return fallback;
    const seen = new Set<string>();
    const types: string[] = [];
    for (const it of json.issueTypes) {
      if (it.subtask) continue;
      const name = String(it.name || "").trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      types.push(name);
    }
    return types.length > 0 ? types : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_WORK_TYPES = ["Bug", "Improvement", "New Feature", "Task"];

/** Fetch available work types for any enabled 3rd-party tracker (live for Jira, standard types for GitHub/Trello/Lark). */
export async function fetchTrackerWorkTypes(tracker: TrackerRow): Promise<{ workTypes: string[]; defaultWorkType: string }> {
  if (tracker.kind === "jira") {
    const cfg = parseConfig(tracker, "jira");
    const workTypes = await fetchJiraIssueTypes(tracker);
    return { workTypes, defaultWorkType: cfg.issueType || workTypes[0] || "Bug" };
  }
  if (tracker.kind === "github") {
    return { workTypes: ["Bug", "Enhancement", "Feature", "Task"], defaultWorkType: "Bug" };
  }
  return { workTypes: DEFAULT_WORK_TYPES, defaultWorkType: "Bug" };
}

export interface TicketStatusResult {
  key: string;
  statusName: string;
  categoryKey?: string;
  mappedStatus: string;
  title?: string;
  mappedPriority?: string;
  issueType?: string;
  labels?: string[];
  assigneeName?: string;
  assigneeEmail?: string;
  assigneeAccountId?: string;
}

export function mapJiraPriorityToAksora(name?: string | null): string | undefined {
  const norm = String(name || "").trim().toLowerCase();
  if (!norm) return undefined;
  if (norm === "highest" || norm === "critical" || norm === "blocker") return "P0";
  if (norm === "high") return "P1";
  if (norm === "medium" || norm === "normal") return "P2";
  if (norm === "low" || norm === "lowest" || norm === "minor" || norm === "trivial") return "P3";
  return undefined;
}

export function mapJiraStatusToBugStatus(jiraStatusName: string, statusCategoryKey?: string): string {
  const norm = jiraStatusName.trim().toLowerCase();
  if (norm.includes("reject") || norm.includes("won't fix") || norm.includes("wontfix") || norm.includes("declined") || norm.includes("invalid")) {
    return "rejected";
  }
  if (norm.includes("close") || norm === "resolved" || norm === "done" || statusCategoryKey === "done") {
    return "closed";
  }
  if (norm.includes("progress") || norm.includes("dev") || statusCategoryKey === "indeterminate") {
    return "in_progress";
  }
  if (norm.includes("retest") || norm.includes("verify") || norm.includes("qa")) {
    return "ready_to_retest";
  }
  if (norm.includes("test")) {
    return "need_to_test";
  }
  return "open";
}

export async function fetchTicketStatus(tracker: TrackerRow, issueKeyOrUrl: string): Promise<TicketStatusResult> {
  const secret = secretOf(tracker);
  const match = issueKeyOrUrl.match(/([A-Z0-9]+-\d+)/i);
  const key = match ? match[1].toUpperCase() : issueKeyOrUrl.trim();

  if (tracker.kind === "jira") {
    const cfg = parseConfig(tracker, "jira");
    const origin = await jiraOrigin(cfg.host);

    const res = await fetch(`${origin}/rest/api/3/issue/${encodeURIComponent(key)}?fields=status,resolution,assignee,summary,priority,labels,issuetype`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`,
        Accept: "application/json",
      },
      redirect: "error",
    });
    if (!res.ok) throw await readError(res, "Jira");
    const json = (await res.json()) as {
      key: string;
      fields?: {
        summary?: string;
        priority?: { name?: string };
        issuetype?: { name?: string };
        labels?: unknown[];
        status?: {
          name?: string;
          statusCategory?: { key?: string; name?: string };
        };
        assignee?: {
          accountId?: string;
          displayName?: string;
          emailAddress?: string;
        } | null;
      };
    };

    const statusName = json.fields?.status?.name || "Unknown";
    const categoryKey = json.fields?.status?.statusCategory?.key;
    const mappedStatus = mapJiraStatusToBugStatus(statusName, categoryKey);
    const assignee = json.fields?.assignee;

    return {
      key: json.key || key,
      statusName,
      categoryKey,
      mappedStatus,
      title: json.fields?.summary?.trim() || undefined,
      mappedPriority: mapJiraPriorityToAksora(json.fields?.priority?.name),
      issueType: json.fields?.issuetype?.name?.trim() || undefined,
      labels: Array.isArray(json.fields?.labels) ? json.fields.labels.map((l) => String(l ?? "").trim()).filter(Boolean) : undefined,
      assigneeName: assignee?.displayName?.trim() || undefined,
      assigneeEmail: assignee?.emailAddress?.trim() || undefined,
      assigneeAccountId: assignee?.accountId?.trim() || undefined,
    };
  }

  if (tracker.kind === "github") {
    const cfg = parseConfig(tracker, "github");
    const issueNum = issueKeyOrUrl.match(/\/issues\/(\d+)/)?.[1] || key.replace(/^[^\d]+/, "");
    const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/issues/${encodeURIComponent(issueNum)}`, {
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Aksora-QA-Hub",
      },
    });
    if (!res.ok) throw await readError(res, "GitHub");
    const json = (await res.json()) as {
      state?: string;
      title?: string;
      assignee?: { name?: string; login?: string } | null;
    };
    const statusName = json.state === "closed" ? "Closed" : "Open";
    return {
      key: `#${issueNum}`,
      statusName,
      mappedStatus: json.state === "closed" ? "closed" : "open",
      title: json.title?.trim() || undefined,
      assigneeName: (json.assignee?.name || json.assignee?.login)?.trim() || undefined,
    };
  }

  if (tracker.kind === "trello") {
    const cfg = parseConfig(tracker, "trello");
    const cardMatch = issueKeyOrUrl.match(/trello\.com\/c\/([a-zA-Z0-9]+)/i);
    const cardId = cardMatch ? cardMatch[1] : issueKeyOrUrl.trim();
    const qs = new URLSearchParams({ key: cfg.apiKey, token: secret, fields: "name,closed" });
    const res = await fetch(`https://api.trello.com/1/cards/${encodeURIComponent(cardId)}?${qs}`, {
      redirect: "error",
    });
    if (!res.ok) throw await readError(res, "Trello");
    const json = (await res.json()) as { name?: string; closed?: boolean };
    const statusName = json.closed ? "Closed" : "Open";
    return {
      key: cardId,
      statusName,
      mappedStatus: json.closed ? "closed" : "open",
      title: json.name?.trim() || undefined,
    };
  }

  if (tracker.kind === "lark") {
    const cfg = parseConfig(tracker, "lark");
    const recMatch = issueKeyOrUrl.match(/\b(rec[a-zA-Z0-9]+)\b/);
    const recordId = recMatch ? recMatch[1] : issueKeyOrUrl.trim();
    const token = await larkTenantToken(cfg.appId, secret);
    const res = await fetch(
      `https://open.larksuite.com/open-apis/bitable/v1/apps/${encodeURIComponent(cfg.baseToken)}/tables/${encodeURIComponent(cfg.tableId)}/records/${encodeURIComponent(recordId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) throw await readError(res, "Lark");
    const json = (await res.json()) as {
      data?: { record?: { fields?: Record<string, unknown> } };
    };
    const fields = json.data?.record?.fields || {};
    const statusRaw = String(fields.Status ?? fields.status ?? "Open").trim() || "Open";
    const titleRaw = String(fields.Title ?? fields.title ?? fields.Name ?? "").trim();
    const priorityRaw = String(fields.Priority ?? fields.priority ?? "").trim();
    return {
      key: recordId,
      statusName: statusRaw,
      mappedStatus: mapJiraStatusToBugStatus(statusRaw),
      title: titleRaw || undefined,
      mappedPriority: mapJiraPriorityToAksora(priorityRaw),
    };
  }

  throw new Error(`Syncing status is not supported for ${tracker.kind}.`);
}

/** Trackers are workspace-owned; only admins/superadmins and PMs may change them. */
export function canManageTrackers(role: string | null | undefined, company: string | null | undefined) {
  return isManagementAdmin(role, company) || normalizeRole(role) === "pm";
}

/** Match a Jira assignee (by email or display name) to an Aksora workspace member name, falling back to Jira display name. */
export async function resolveJiraAssigneeToSuggestedDev(
  workspaceId: number | null | undefined,
  company: string,
  assigneeName?: string,
  assigneeEmail?: string,
): Promise<string> {
  let cleanName = (assigneeName || "").trim();
  let cleanEmail = (assigneeEmail || "").trim();
  const parenEmailMatch = cleanName.match(/^(.+?)\s*\(([^()\s]+@[^()\s]+)\)$/);
  if (parenEmailMatch) {
    cleanName = parenEmailMatch[1].trim();
    if (!cleanEmail) cleanEmail = parenEmailMatch[2].trim();
  }
  if (!cleanName && !cleanEmail) return "";

  const member = workspaceId
    ? await db.get<{ name: string }>(
        `SELECT u."name" FROM "User" u
         LEFT JOIN "WorkspaceMembership" wm ON wm."userId" = u."id" AND wm."workspaceId" = ?
         WHERE u."deletedAt" IS NULL
           AND (wm."workspaceId" = ? OR u."workspaceId" = ? OR u."activeWorkspaceId" = ?)
           AND (
             (? != '' AND LOWER(u."email") = LOWER(?))
             OR (? != '' AND LOWER(u."name") = LOWER(?))
           )
         LIMIT 1`,
        [workspaceId, workspaceId, workspaceId, workspaceId, cleanEmail, cleanEmail, cleanName, cleanName],
      )
    : await db.get<{ name: string }>(
        `SELECT "name" FROM "User"
         WHERE "deletedAt" IS NULL AND "company" = ?
           AND (
             (? != '' AND LOWER("email") = LOWER(?))
             OR (? != '' AND LOWER("name") = LOWER(?))
           )
         LIMIT 1`,
        [company, cleanEmail, cleanEmail, cleanName, cleanName],
      );

  return member?.name?.trim() || cleanName || cleanEmail;
}
