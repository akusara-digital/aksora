import { clsx, type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

/**
 * Returns true only for http:// and https:// URLs. Use before rendering any
 * user-supplied URL (attachment link, vault entry URL, etc.) in an href -
 * otherwise a "javascript:" or "data:" scheme can execute script on click.
 */
export function isSafeHref(url: string): boolean {
  try {
    const parsed = new URL(url, typeof window !== "undefined" ? window.location.origin : "http://localhost");
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeDate(value: string | Date): Date {
  if (typeof value !== "string") return new Date(value);
  // Server stores "YYYY-MM-DD HH:MM:SS" (space, no offset) in UTC. Browsers need
  // ISO "T" separator, and a "Z" suffix so it's parsed as UTC and displayed in
  // the viewer's own local time zone instead of being misread as local time.
  let normalized = value.replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(normalized) && !/[Zz]|[+-]\d{2}:?\d{2}$/.test(normalized)) {
    normalized += "Z";
  }
  return new Date(normalized);
}

export function formatDate(value?: string | Date | null, locale = "en-US", timeZone?: string) {
  if (!value) return "-";
  try {
    const date = normalizeDate(value);
    if (isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(locale || "en-US", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      ...(timeZone ? { timeZone } : {}),
    }).format(date);
  } catch {
    return String(value);
  }
}

export function formatDateTime(value?: string | Date | null, locale = "en-US", timeZone?: string) {
  if (!value) return "-";
  try {
    const date = normalizeDate(value);
    if (isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(locale || "en-US", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      ...(timeZone ? { timeZone } : {}),
    }).format(date);
  } catch {
    return String(value);
  }
}

export function toDateInput(value?: string | Date | null) {
  if (!value) return "";
  try {
    const date = normalizeDate(value);
    if (isNaN(date.getTime())) return "";
    return date.toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

export function normalizeMultiline(value: unknown) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim();
}

function formatDisplaySegment(segment: string): string {
  if (!segment) return segment;
  if (segment.includes("/")) {
    return segment
      .split("/")
      .map((part) => formatDisplaySegment(part))
      .join("/");
  }
  if (/^[A-Z0-9]{2,4}$/.test(segment)) return segment;
  return segment.slice(0, 1).toUpperCase() + segment.slice(1).toLowerCase();
}

export function formatDisplayText(value?: string | number | null): string {
  const text = String(value ?? "").trim();
  if (!text) return "-";
  const normalized = text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return normalized.split(" ").map(formatDisplaySegment).join(" ");
}

export function codeFromId(prefix: string, id: number) {
  return `${prefix}-${String(id).padStart(3, "0")}`;
}

export function formatRelativeTime(value?: string | Date | null): string {
  if (!value) return "-";
  try {
    const date = normalizeDate(typeof value === "string" ? value : value);
    if (isNaN(date.getTime())) return String(value);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);

    if (diffSec < 60) return "just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHour < 24) return `${diffHour}h ago`;
    if (diffDay < 7) return `${diffDay}d ago`;
    if (diffDay < 30) return `${Math.floor(diffDay / 7)}w ago`;
    return formatDate(value);
  } catch {
    return String(value ?? "-");
  }
}

export function formatDuration(minutes?: number | string | null): string {
  if (minutes == null || minutes === "") return "-";
  const num = typeof minutes === "number" ? minutes : parseInt(String(minutes).replace(/\D+/g, ""), 10);
  if (isNaN(num) || num <= 0) return "-";
  const h = Math.floor(num / 60);
  const m = num % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m (${num}m)`;
  if (h > 0) return `${h}h (${num}m)`;
  return `${m}m`;
}

export function decomposeDuration(minutes?: number | string | null): { hours: number; minutes: number; totalMinutes: number } {
  if (minutes == null || minutes === "") return { hours: 0, minutes: 0, totalMinutes: 0 };
  const num = typeof minutes === "number" ? minutes : parseInt(String(minutes).replace(/\D+/g, ""), 10);
  if (isNaN(num) || num <= 0) return { hours: 0, minutes: 0, totalMinutes: 0 };
  return {
    hours: Math.floor(num / 60),
    minutes: num % 60,
    totalMinutes: num,
  };
}

export function composeDuration(hours: number | string, minutes: number | string): number {
  const h = Math.max(0, parseInt(String(hours || 0).replace(/\D+/g, ""), 10) || 0);
  const m = Math.max(0, parseInt(String(minutes || 0).replace(/\D+/g, ""), 10) || 0);
  return h * 60 + m;
}

export function parseTimeToMinutes(time: unknown): number | undefined {
  const str = String(time ?? "").trim();
  if (!str) return undefined;
  const m = /(?:^|T)(\d{1,2})[:.](\d{2})/.exec(str);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

export function normalizeTimeString(time: unknown): string {
  const mins = parseTimeToMinutes(time);
  if (mins === undefined) return String(time ?? "").trim();
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function calculateDurationFromTime(start: unknown, end: unknown): number | undefined {
  const s = parseTimeToMinutes(start);
  const e = parseTimeToMinutes(end);
  if (s === undefined || e === undefined) return undefined;
  const diff = e >= s ? e - s : e + 24 * 60 - s;
  return diff > 0 ? diff : undefined;
}

export function addMinutesToTime(start: unknown, minutes: number): string | undefined {
  const s = parseTimeToMinutes(start);
  if (s === undefined || isNaN(minutes) || minutes <= 0) return undefined;
  const total = s + minutes;
  const h = Math.floor(total / 60) % 24;
  const mins = total % 60;
  return `${String(h).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function buildEvidenceFilename(
  ext = "webp",
  options?: { title?: string; index?: number; now?: Date },
): string {
  const cleanExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "webp";
  const now = options?.now ?? new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${pad(now.getDate())}${pad(now.getMonth() + 1)}${now.getFullYear()}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const rawSlug = String(options?.title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36)
    .replace(/-+$/g, "");
  const slug = rawSlug || "evidence";
  const suffix = options?.index !== undefined && options.index > 0 ? `-${options.index + 1}` : "";
  const rand = Math.random().toString(16).slice(2, 6).padEnd(4, "0");
  return `aksora-${slug}-${stamp}-${rand}${suffix}.${cleanExt}`;
}

export function isImageEvidenceItem(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("data:image/")) return true;
  if (trimmed.startsWith("/api/uploads/")) return true;
  if (/^https?:\/\//i.test(trimmed)) {
    const withoutQuery = trimmed.split(/[?#]/)[0];
    if (/\.(webp|png|jpe?g|gif|avif|svg)$/i.test(withoutQuery)) return true;
  }
  return false;
}

export function extractEvidenceUrls(text?: string | null): string[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s)<>\]"']+/gi) || [];
  return Array.from(
    new Set(matches.map((u) => u.replace(/[.,;!?]+$/, "")).filter(Boolean)),
  );
}

export function parseEvidenceValue(raw?: string | null): {
  images: string[];
  links: string[];
  all: string[];
} {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { images: [], links: [], all: [] };
  let list: string[] = [trimmed];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        list = parsed.map((v) => String(v ?? "").trim()).filter(Boolean);
      }
    } catch {
      list = [trimmed];
    }
  }
  const images = list.filter((v) => isImageEvidenceItem(v));
  const links = list.filter((v) => !isImageEvidenceItem(v));
  return { images, links, all: list };
}

export function mergeEvidenceValue(options: {
  images?: string[];
  links?: string[];
  textSources?: Array<string | null | undefined>;
  existingEvidence?: string;
  maxPerType?: number;
}): string {
  const max = options.maxPerType ?? 10;
  const existing = parseEvidenceValue(options.existingEvidence);
  const extractedFromText = (options.textSources || []).flatMap((t) => extractEvidenceUrls(t));

  const nextLinks = Array.from(
    new Set([
      ...existing.links,
      ...(options.links || []).map((l) => l.trim()).filter(Boolean),
      ...extractedFromText.filter((u) => !isImageEvidenceItem(u)),
    ]),
  ).slice(0, max);

  const nextImages = Array.from(
    new Set([
      ...existing.images,
      ...(options.images || []).map((i) => i.trim()).filter(Boolean),
      ...extractedFromText.filter((u) => isImageEvidenceItem(u)),
    ]),
  ).slice(0, max);

  const all = [...nextLinks, ...nextImages];
  if (all.length === 0) return "";
  if (all.length === 1) return all[0];
  return JSON.stringify(all);
}

