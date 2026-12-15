import { readFile } from "fs/promises";
import path from "path";
import { validateOutboundUrlAsync } from "./ssrf-guard";
import { parseEvidenceValue } from "./utils";

export type LLMImageInput = string | { base64?: string; mimeType?: string } | null | undefined;

export interface ResolvedLLMImage {
  base64: string;
  mimeType: string;
}

const MAX_IMAGES = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_FETCH_TIMEOUT_MS = 10_000;
const DATA_IMAGE_RE = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/;
const LOCAL_UPLOAD_RE = /^\/uploads\/([a-zA-Z0-9._-]+)$/;

export function detectMimeTypeFromBase64(rawBase64: string): string | undefined {
  if (rawBase64.startsWith("iVBOR")) return "image/png";
  if (rawBase64.startsWith("/9j/")) return "image/jpeg";
  if (rawBase64.startsWith("UklGR")) return "image/webp";
  if (rawBase64.startsWith("R0lGOD")) return "image/gif";
  return undefined;
}

function detectMimeTypeFromBuffer(buf: Buffer, fallbackExt?: string): string | undefined {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50) return "image/png";
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf.length >= 12 && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.length >= 3 && buf.subarray(0, 3).toString("ascii") === "GIF") return "image/gif";
  if (fallbackExt) {
    const ext = fallbackExt.toLowerCase();
    if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
    if (ext === "png" || ext === "webp" || ext === "gif") return `image/${ext}`;
  }
  return undefined;
}

/**
 * Collects and deduplicates image entries from single imageBase64, images[], and/or an evidence field.
 */
export function collectImageInputs(opts: {
  imageBase64?: string;
  mimeType?: string;
  images?: LLMImageInput[];
  evidence?: string;
}): Array<{ value: string; mimeType?: string }> {
  const seen = new Set<string>();
  const collected: Array<{ value: string; mimeType?: string }> = [];

  const push = (value?: string | null, mimeType?: string) => {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (!trimmed || seen.has(trimmed) || collected.length >= MAX_IMAGES) return;
    seen.add(trimmed);
    collected.push({ value: trimmed, mimeType: mimeType?.trim() || undefined });
  };

  if (opts.imageBase64) {
    push(opts.imageBase64, opts.mimeType);
  }
  if (Array.isArray(opts.images)) {
    for (const item of opts.images) {
      if (!item) continue;
      if (typeof item === "string") {
        push(item, opts.mimeType);
      } else if (item.base64) {
        push(item.base64, item.mimeType || opts.mimeType);
      }
    }
  }
  if (opts.evidence) {
    const { images } = parseEvidenceValue(opts.evidence);
    for (const img of images) {
      push(img);
    }
  }

  return collected;
}

/**
 * Resolves data URLs, raw base64, local /uploads/* files, and safe https:// image URLs
 * into normalized { base64, mimeType } payloads suitable for Gemini, Anthropic, and OpenAI-compatible vision APIs.
 */
export async function resolveLLMImages(opts: {
  imageBase64?: string;
  mimeType?: string;
  images?: LLMImageInput[];
  evidence?: string;
}): Promise<ResolvedLLMImage[]> {
  const inputs = collectImageInputs(opts);
  if (inputs.length === 0) return [];

  const resolved: ResolvedLLMImage[] = [];

  for (const item of inputs) {
    const { value } = item;

    // 1. Inline data URL: always trust embedded MIME type over any caller default
    const dataMatch = value.match(DATA_IMAGE_RE);
    if (dataMatch) {
      const mimeType = dataMatch[1].toLowerCase();
      const rawBase64 = dataMatch[2].replace(/\s+/g, "");
      if (rawBase64) {
        resolved.push({ base64: rawBase64, mimeType });
      }
      continue;
    }

    // 2. Local /uploads/<filename> stored in public/uploads/
    const localMatch = value.match(LOCAL_UPLOAD_RE);
    if (localMatch) {
      try {
        const filename = path.basename(localMatch[1]);
        const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
        const fullPath = path.resolve(uploadsRoot, filename);
        if (!fullPath.startsWith(uploadsRoot + path.sep)) continue;
        const buf = await readFile(fullPath);
        if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) continue;
        const ext = filename.split(".").pop();
        const mimeType = detectMimeTypeFromBuffer(buf, ext);
        if (!mimeType) continue;
        resolved.push({ base64: buf.toString("base64"), mimeType });
      } catch {
        // Skip missing/unreadable local upload without failing the AI call
      }
      continue;
    }

    // 3. Remote HTTPS image URL (e.g. Vercel Blob or external screenshot host)
    if (/^https?:\/\//i.test(value)) {
      if (!/^https:\/\//i.test(value)) continue;
      try {
        const ssrfErr = await validateOutboundUrlAsync(value);
        if (ssrfErr) continue;
        const res = await fetch(value, {
          redirect: "error",
          signal: AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS),
        });
        if (!res.ok) continue;
        const contentType = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() || "";
        const urlExt = new URL(value).pathname.match(/\.(png|jpe?g|webp|gif)$/i)?.[1];
        if (!contentType.startsWith("image/") && !urlExt) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) continue;
        const mimeType =
          (contentType.startsWith("image/") ? contentType : undefined) ||
          detectMimeTypeFromBuffer(buf, urlExt) ||
          "image/png";
        resolved.push({ base64: buf.toString("base64"), mimeType });
      } catch {
        // Skip unreachable remote image without failing the AI call
      }
      continue;
    }

    // 4. Relative non-upload path or invalid URI — skip rather than sending corrupted base64
    if (value.startsWith("/") || value.startsWith("blob:") || value.startsWith("file:")) {
      continue;
    }

    // 5. Raw base64 string (no data: prefix)
    const cleanBase64 = value.replace(/\s+/g, "");
    if (cleanBase64.length >= 16) {
      const detected = detectMimeTypeFromBase64(cleanBase64);
      resolved.push({
        base64: cleanBase64,
        mimeType: detected || item.mimeType || "image/png",
      });
    }
  }

  return resolved;
}
