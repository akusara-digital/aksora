import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/lib/ssrf-guard", () => ({
  validateOutboundUrlAsync: vi.fn().mockResolvedValue(null),
}));

import { resolveLLMImages, collectImageInputs } from "@/lib/ai-images";
import { callLLM } from "@/lib/ai-service";
import { isVisionCapableModel } from "@/lib/ai-types";
import { triageBug } from "@/lib/bug-triage";

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const WEBP_DATA_URL = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";

describe("ai-images - resolution, MIME detection, and deduplication", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("deduplicates identical images across imageBase64 and images[] and trusts embedded data URL MIME", async () => {
    const resolved = await resolveLLMImages({
      imageBase64: WEBP_DATA_URL,
      mimeType: "image/png", // wrong caller default should NOT override webp data URL
      images: [
        { base64: WEBP_DATA_URL, mimeType: "image/png" },
        `data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/`,
      ],
    });

    expect(resolved).toHaveLength(2);
    expect(resolved[0].mimeType).toBe("image/webp");
    expect(resolved[0].base64).toBe("UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=");
    expect(resolved[1].mimeType).toBe("image/jpeg");
  });

  it("detects MIME type from raw base64 magic bytes", async () => {
    const resolved = await resolveLLMImages({
      imageBase64: PNG_B64,
    });
    expect(resolved).toHaveLength(1);
    expect(resolved[0].mimeType).toBe("image/png");
    expect(resolved[0].base64).toBe(PNG_B64);
  });

  it("fetches remote https:// image URLs and skips non-image or invalid paths safely", async () => {
    const fakeBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ "content-type": "image/png" }),
      arrayBuffer: async () => fakeBytes.buffer.slice(fakeBytes.byteOffset, fakeBytes.byteOffset + fakeBytes.byteLength),
    } as unknown as Response);

    const resolved = await resolveLLMImages({
      evidence: JSON.stringify([
        "https://cdn.example.com/bug-screenshot.png",
        "https://bugsnap.example.com/v/abc-123",
        "blob:http://localhost:3000/abc",
        "/uploads/../../etc/passwd",
      ]),
    });

    expect(resolved).toHaveLength(1);
    expect(resolved[0].mimeType).toBe("image/png");
    expect(resolved[0].base64).toBe(fakeBytes.toString("base64"));
  });

  it("collectImageInputs ignores non-image links in evidence string", () => {
    const items = collectImageInputs({
      evidence: JSON.stringify(["https://loom.com/share/123", WEBP_DATA_URL]),
    });
    expect(items).toHaveLength(1);
    expect(items[0].value).toBe(WEBP_DATA_URL);
  });
});

describe("callLLM vision payload formatting across providers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("sends deduplicated webp image with exact media_type to Anthropic", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ text: "{\"ok\":true}" }], usage: { input_tokens: 10, output_tokens: 5 } }),
    } as unknown as Response);
    globalThis.fetch = fetchMock;

    await callLLM({
      provider: "anthropic",
      model: "claude-3-5-sonnet-20241022",
      apiKey: "sk-ant-test",
      systemPrompt: "sys",
      userPrompt: "inspect bug",
      imageBase64: WEBP_DATA_URL,
      mimeType: "image/png",
      images: [{ base64: WEBP_DATA_URL, mimeType: "image/png" }],
    });

    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const userContent = body.messages[0].content;
    const imageParts = userContent.filter((p: { type: string }) => p.type === "image");
    expect(imageParts).toHaveLength(1);
    expect(imageParts[0].source.media_type).toBe("image/webp");
  });

  it("triageBug passes evidence screenshots as vision images instead of raw base64 text", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ tier: "P1", confidence: 90, reasoning: "Visible 500 banner", suggestedSeverity: "High" }) }] } }],
      }),
    } as unknown as Response);
    globalThis.fetch = fetchMock;

    const result = await triageBug(
      {
        title: "[Checkout] Error 500",
        evidence: JSON.stringify([WEBP_DATA_URL, "https://bugsnap.example.com/v/1"]),
      },
      { provider: "google", model: "gemini-2.0-flash", apiKey: "test-key" },
      { workspaceId: 1, userId: 1 },
    );

    expect(result.tier).toBe("P1");
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const parts = body.contents[0].parts;
    expect(parts[0].text).not.toContain("data:image/webp;base64");
    expect(parts[0].text).toContain("https://bugsnap.example.com/v/1");
    expect(parts[1]).toEqual({
      inline_data: {
        mime_type: "image/webp",
        data: "UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=",
      },
    });
  });
});

describe("isVisionCapableModel", () => {
  it("flags known text-only models and allows vision-capable models", () => {
    expect(isVisionCapableModel("google", "gemini-2.0-flash")).toBe(true);
    expect(isVisionCapableModel("openai", "gpt-4o-mini")).toBe(true);
    expect(isVisionCapableModel("openai", "o3-mini")).toBe(false);
    expect(isVisionCapableModel("anthropic", "claude-3-5-sonnet-20241022")).toBe(true);
    expect(isVisionCapableModel("deepseek", "deepseek-chat")).toBe(false);
    expect(isVisionCapableModel("deepseek", "deepseek-reasoner")).toBe(false);
    expect(isVisionCapableModel("groq", "llama-3.3-70b-versatile")).toBe(false);
    expect(isVisionCapableModel("groq", "llama-3.2-11b-vision-preview")).toBe(true);
    expect(isVisionCapableModel("9router-public", "deepseek-chat")).toBe(false);
    expect(isVisionCapableModel("9router-public", "custom-router-model")).toBe(true);
  });
});
