import { NextRequest, NextResponse } from "next/server";
import { authEnabled, createSessionToken, validateCredentials, sessionCookieName, sessionCookieOptions, DEFAULT_SESSION_MAX_AGE_SECONDS, createTempMfaToken } from "@/lib/auth";
import { rateLimitKey, isRateLimited, recordFailedAttempt, clearRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const MIN_PASSWORD_LENGTH = 6;

export async function POST(request: NextRequest) {
  if (!authEnabled()) {
    return NextResponse.json({ error: "AUTH_SECRET is not configured. Restart the dev server after setting .env." }, { status: 500 });
  }

  try {
    const body = await request.json().catch(() => null) as { email?: string; password?: string; rememberMe?: boolean; turnstileToken?: string } | null;
    const email = body?.email?.trim() || "";
    const password = body?.password || "";
    const turnstileToken = body?.turnstileToken?.trim() || "";
    const rememberMe = Boolean(body?.rememberMe);

    // Input validation
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }
    if (!validateEmail(email)) {
      return NextResponse.json({ error: "Invalid email format." }, { status: 400 });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` }, { status: 400 });
    }

    // Rate limiting & Cloudflare Turnstile anti-bot check
    const ip = getClientIp(request);
    if (!(await verifyTurnstile(turnstileToken, ip))) {
      return NextResponse.json({ error: "Security verification failed. Please refresh and try again." }, { status: 400 });
    }
    const key = rateLimitKey(ip, email);
    const { limited, retryAfterSeconds } = await isRateLimited(key);
    if (limited) {
      return NextResponse.json(
        { error: `Too many login attempts. Try again in ${retryAfterSeconds} seconds.` },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
      );
    }

    const user = await validateCredentials(email, password);
    if (!user) {
      await recordFailedAttempt(key);
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (!user.emailVerified) {
      return NextResponse.json({ error: "Please verify your email before signing in.", code: "EMAIL_NOT_VERIFIED" }, { status: 403 });
    }

    // Success - clear rate limit
    await clearRateLimit(key);

    if (user.mfaEnabled) {
      const tempToken = await createTempMfaToken(user.id);
      return NextResponse.json({
        requiresMfa: true,
        tempToken,
      });
    }

    const maxAge = body?.rememberMe === false ? 60 * 60 * 6 : DEFAULT_SESSION_MAX_AGE_SECONDS;
    const token = await createSessionToken(email, user, maxAge * 1000);
    const response = NextResponse.json({
      ok: true,
      role: user.role,
      company: user.company,
      uuid: user.uuid,
      workspaceId: user.activeWorkspaceId,
      workspaceUuid: user.workspaceUuid,
    });
    response.cookies.set(sessionCookieName(), token, sessionCookieOptions(maxAge));
    return response;
  } catch (error) {
    console.error("Login Error:", error);
    return NextResponse.json({ error: "Login failed. Check server logs for details." }, { status: 500 });
  }
}
