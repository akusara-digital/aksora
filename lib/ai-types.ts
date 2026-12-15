/**
 * Provider metadata, types, and model catalog constants for Aksora AI.
 */

export const SUPPORTED_PROVIDERS = [
  "google",
  "openai",
  "anthropic",
  "groq",
  "deepseek",
  "9router-public",
] as const;

export const CONFIGURABLE_PROVIDERS = [
  "google",
  "openai",
  "anthropic",
  "groq",
  "deepseek",
  "9router-public",
] as const;

export type SupportedProvider = (typeof SUPPORTED_PROVIDERS)[number];

export const DEFAULT_AI_MODELS: Record<SupportedProvider, string[]> = {
  google: [
    "gemini-2.0-flash",
    "gemini-1.5-flash",
    "gemini-1.5-pro",
  ],
  openai: [
    "gpt-4o-mini",
    "gpt-4o",
    "o3-mini",
    "o1",
    "o1-mini",
  ],
  anthropic: [
    "claude-3-5-sonnet-20241022",
    "claude-3-5-haiku-20241022",
  ],
  groq: [
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
    "deepseek-r1-distill-llama-70b",
  ],
  deepseek: [
    "deepseek-chat",
    "deepseek-reasoner",
  ],
  "9router-public": [],
};

export const AI_PROVIDER_LABELS: Record<
  SupportedProvider,
  { label: string; placeholder: string; docUrl: string; color: string }
> = {
  google: {
    label: "Google Gemini",
    placeholder: "AIzaSy...",
    docUrl: "https://aistudio.google.com/app/apikey",
    color: "bg-blue-600 text-white",
  },
  openai: {
    label: "OpenAI",
    placeholder: "sk-proj-...",
    docUrl: "https://platform.openai.com/api-keys",
    color: "bg-emerald-600 text-white",
  },
  anthropic: {
    label: "Anthropic Claude",
    placeholder: "sk-ant-...",
    docUrl: "https://console.anthropic.com/settings/keys",
    color: "bg-amber-600 text-white",
  },
  groq: {
    label: "Groq",
    placeholder: "gsk_...",
    docUrl: "https://console.groq.com/keys",
    color: "bg-orange-600 text-white",
  },
  deepseek: {
    label: "DeepSeek",
    placeholder: "sk-...",
    docUrl: "https://platform.deepseek.com/api_keys",
    color: "bg-cyan-600 text-white",
  },
  "9router-public": {
    label: "9Router",
    placeholder: "sk-9router-...",
    docUrl: "https://developers.cloudflare.com/cloudflare-one/",
    color: "bg-slate-700 text-white",
  },
};

export interface CallLLMOptions {
  provider: string;
  model?: string;
  apiKey?: string;
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  maxTokens?: number;
  publicBaseUrl?: string;
  imageBase64?: string;
  mimeType?: string;
  images?: Array<string | { base64: string; mimeType?: string }>;
  /** Optional raw evidence string (data URLs, /uploads/*, or https:// image URLs) to extract images from. */
  evidence?: string;
  /** Optional usage attribution; when set the call is logged to AiUsageLog. */
  usage?: { feature: string; workspaceId?: number | null; userId?: number | null };
}

export interface CallLLMResult {
  content: string;
  provider: string;
  model: string;
  totalTokens?: number;
}

const KNOWN_TEXT_ONLY_MODEL_RE =
  /(deepseek-(chat|reasoner|coder|r1)|llama-3\.[13]|llama-3\.2-(1b|3b)|gpt-3\.5|^o[13]-mini|mixtral|gemma2|claude-2|claude-instant|text-embedding)/i;
const KNOWN_VISION_MODEL_RE =
  /(vision|vl|llava|pixtral|gemini|gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|gpt-4-turbo|chatgpt-4o|claude-3|claude-4|claude-(sonnet|opus|haiku)-4|llama-4|maverick|scout|janus|^o[134]($|-(?!mini)))/i;

/**
 * Returns false when the selected provider/model is known to be text-only
 * (cannot read attached screenshots/images). Conservative for custom/proxy models.
 */
export function isVisionCapableModel(provider?: string, model?: string): boolean {
  const p = (provider || "").toLowerCase().trim();
  const m = (model || "").toLowerCase().trim();
  if (!p) return true;

  if (p === "deepseek") {
    return /vl|janus/i.test(m);
  }
  if (p === "groq") {
    return /(vision|llama-4|maverick|scout|llava|pixtral|vl)/i.test(m);
  }
  if (p === "google") {
    return !m || !/embedding|aqa/i.test(m);
  }
  if (p === "anthropic") {
    return !m || !/claude-2|claude-instant/i.test(m);
  }
  if (p === "openai") {
    if (!m) return true;
    if (KNOWN_TEXT_ONLY_MODEL_RE.test(m)) return false;
    return KNOWN_VISION_MODEL_RE.test(m);
  }
  // 9router-public or custom provider: only warn on known text-only model names
  if (m && KNOWN_TEXT_ONLY_MODEL_RE.test(m) && !/(vision|vl)/i.test(m)) {
    return false;
  }
  return true;
}
