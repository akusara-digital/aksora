import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("turnstile", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it("disables Turnstile when only TURNSTILE_SECRET_KEY is set without NEXT_PUBLIC_TURNSTILE_SITE_KEY", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret-only";
    const { turnstileEnabled, verifyTurnstile } = await import("@/lib/turnstile");

    expect(turnstileEnabled()).toBe(false);
    expect(await verifyTurnstile("", "1.2.3.4")).toBe(true);
  });

  it("disables Turnstile when only NEXT_PUBLIC_TURNSTILE_SITE_KEY is set without secret", async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "site-only";
    const { turnstileEnabled, verifyTurnstile } = await import("@/lib/turnstile");

    expect(turnstileEnabled()).toBe(false);
    expect(await verifyTurnstile("", "1.2.3.4")).toBe(true);
  });

  it("verifies token against Cloudflare when both secret and site key are configured", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret-key";
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "site-key";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));

    const { turnstileEnabled, verifyTurnstile } = await import("@/lib/turnstile");

    expect(turnstileEnabled()).toBe(true);
    expect(await verifyTurnstile("", "1.2.3.4")).toBe(false);
    expect(await verifyTurnstile("valid-token", "1.2.3.4")).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
