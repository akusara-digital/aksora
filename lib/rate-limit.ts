/**
 * Postgres-backed rate limiter for auth endpoints.
 * Tracks attempts by key (IP + email) with a sliding window.
 */

import { db } from "@/lib/db";
import type { NextRequest } from "next/server";

// This app deploys on Vercel (see vercel.json). Vercel's edge sets
// `x-real-ip` to the actual connecting client and APPENDS the real IP as
// the LAST entry of `x-forwarded-for` — every entry before that is
// client-supplied and spoofable by anyone who sets their own
// X-Forwarded-For header. Taking the FIRST entry (as a naive proxy-chain
// read would) lets an attacker put a fresh fake IP on every request and
// bypass IP-keyed rate limiting entirely. Prefer x-real-ip; fall back to
// the LAST x-forwarded-for entry only if x-real-ip is absent.
export function getClientIp(request: NextRequest): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const parts = forwardedFor.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return "unknown";
}

type RateLimitRow = {
  attempts: number | string | null;
  firstAttempt: Date | string | null;
  lockedUntil: Date | string | null;
};

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;

export type RateLimitOptions = {
  maxAttempts?: number;
  windowMs?: number;
  lockoutMs?: number;
};

function getRateLimitOptions(options?: RateLimitOptions) {
  return {
    maxAttempts: options?.maxAttempts ?? MAX_ATTEMPTS,
    windowMs: options?.windowMs ?? WINDOW_MS,
    lockoutMs: options?.lockoutMs ?? LOCKOUT_MS,
  };
}

function cleanupSql(windowMs: number) {
  return `
  WITH cleaned AS (
    DELETE FROM "RateLimitAttempt"
    WHERE ("lockedUntil" IS NOT NULL AND "lockedUntil" < CURRENT_TIMESTAMP)
       OR ("lockedUntil" IS NULL AND "firstAttempt" < CURRENT_TIMESTAMP - (${windowMs} * INTERVAL '1 millisecond'))
  )
`;
}

function toMs(value: Date | string | null | undefined): number {
  if (!value) return 0;
  const parsed = value instanceof Date ? value : new Date(value);
  const time = parsed.getTime();
  return Number.isFinite(time) ? time : 0;
}

// Upstash Redis REST support (zero-dependency via fetch). Falls back to Postgres / memory when unset.
function getUpstashConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "").trim();
  return url && token ? { url, token } : null;
}

async function upstashPipeline(commands: Array<Array<string | number>>): Promise<Array<{ result?: unknown }> | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
    });
    if (!res.ok) return null;
    return (await res.json()) as Array<{ result?: unknown }>;
  } catch {
    return null;
  }
}

// In-memory sliding window fallback when Redis is unset or unreachable
const memoryRateLimitStore = new Map<string, { count: number; expiresAt: number }>();

export async function checkDistributedRateLimit(
  key: string,
  limit = 60,
  windowMs = 60 * 1000,
): Promise<{ limited: boolean; remaining: number; resetAfterMs: number }> {
  const redisKey = `rl:mem:${key}`;
  const resp = await upstashPipeline([
    ["INCR", redisKey],
    ["PTTL", redisKey],
  ]);
  if (resp && resp.length >= 2) {
    const count = Number(resp[0]?.result ?? 1);
    let ttl = Number(resp[1]?.result ?? -1);
    if (ttl < 0) {
      await upstashPipeline([["PEXPIRE", redisKey, windowMs]]);
      ttl = windowMs;
    }
    const limited = count > limit;
    return { limited, remaining: Math.max(0, limit - count), resetAfterMs: Math.max(0, ttl) };
  }
  return checkMemoryRateLimit(key, limit, windowMs);
}

export function checkMemoryRateLimit(
  key: string,
  limit = 60,
  windowMs = 60 * 1000,
): { limited: boolean; remaining: number; resetAfterMs: number } {
  const now = Date.now();
  const entry = memoryRateLimitStore.get(key);

  if (!entry || now > entry.expiresAt) {
    memoryRateLimitStore.set(key, { count: 1, expiresAt: now + windowMs });
    return { limited: false, remaining: limit - 1, resetAfterMs: windowMs };
  }

  if (entry.count >= limit) {
    return { limited: true, remaining: 0, resetAfterMs: Math.max(0, entry.expiresAt - now) };
  }

  entry.count += 1;
  return { limited: false, remaining: limit - entry.count, resetAfterMs: Math.max(0, entry.expiresAt - now) };
}

export function rateLimitKey(ip: string, email: string): string {
  return `${ip}|${email.toLowerCase().trim()}`;
}

export async function isRateLimited(key: string, options?: RateLimitOptions): Promise<{ limited: boolean; retryAfterSeconds?: number }> {
  const { maxAttempts, windowMs } = getRateLimitOptions(options);
  const redisResp = await upstashPipeline([
    ["GET", `rl:auth:${key}`],
    ["PTTL", `rl:auth:${key}`],
  ]);
  if (redisResp && redisResp.length >= 2 && redisResp[0]?.result !== null && redisResp[0]?.result !== undefined) {
    const count = Number(redisResp[0].result);
    const pttl = Number(redisResp[1]?.result ?? 0);
    if (count >= maxAttempts && pttl > 0) {
      return { limited: true, retryAfterSeconds: Math.ceil(pttl / 1000) };
    }
    return { limited: false };
  }
  try {
    const rows = await db.query<RateLimitRow>(`${cleanupSql(windowMs)} SELECT "attempts", "firstAttempt", "lockedUntil" FROM "RateLimitAttempt" WHERE "key" = ? LIMIT 1`, [key]);
    const entry = rows[0];
    if (!entry) return { limited: false };

    const now = Date.now();
    const lockedUntilMs = toMs(entry.lockedUntil);
    if (lockedUntilMs > now) {
      return {
        limited: true,
        retryAfterSeconds: Math.ceil((lockedUntilMs - now) / 1000),
      };
    }

    const firstAttemptMs = toMs(entry.firstAttempt);
    if (firstAttemptMs && now - firstAttemptMs > windowMs) {
      await db.run('DELETE FROM "RateLimitAttempt" WHERE "key" = ?', [key]);
    }

    return { limited: false };
  } catch (err) {
    console.warn("[RateLimit] Transient error checking rate limit, allowing request:", err instanceof Error ? err.message : String(err));
    return { limited: false };
  }
}

export async function recordFailedAttempt(key: string, options?: RateLimitOptions): Promise<void> {
  const { maxAttempts, windowMs, lockoutMs } = getRateLimitOptions(options);
  const redisKey = `rl:auth:${key}`;
  const redisResp = await upstashPipeline([["INCR", redisKey]]);
  if (redisResp && redisResp[0]?.result !== undefined) {
    const count = Number(redisResp[0].result);
    const ttl = count >= maxAttempts ? lockoutMs : windowMs;
    await upstashPipeline([["PEXPIRE", redisKey, ttl]]);
    return;
  }
  await db.run(
    `${cleanupSql(windowMs)}
     INSERT INTO "RateLimitAttempt" AS r ("key", "attempts", "firstAttempt", "lockedUntil")
     VALUES (?, 1, CURRENT_TIMESTAMP, NULL)
     ON CONFLICT ("key") DO UPDATE SET
       "attempts" = CASE
         WHEN r."firstAttempt" < CURRENT_TIMESTAMP - (${windowMs} * INTERVAL '1 millisecond') THEN 1
         ELSE r."attempts" + 1
       END,
       "firstAttempt" = CASE
         WHEN r."firstAttempt" < CURRENT_TIMESTAMP - (${windowMs} * INTERVAL '1 millisecond') THEN CURRENT_TIMESTAMP
         ELSE r."firstAttempt"
       END,
       "lockedUntil" = CASE
         WHEN r."firstAttempt" < CURRENT_TIMESTAMP - (${windowMs} * INTERVAL '1 millisecond') THEN NULL
         WHEN r."attempts" + 1 >= ${maxAttempts} THEN CURRENT_TIMESTAMP + (${lockoutMs} * INTERVAL '1 millisecond')
         ELSE r."lockedUntil"
       END`,
    [key],
  );
}

export async function clearRateLimit(key: string): Promise<void> {
  if (getUpstashConfig()) {
    await upstashPipeline([["DEL", `rl:auth:${key}`]]);
    return;
  }
  await db.run('DELETE FROM "RateLimitAttempt" WHERE "key" = ?', [key]);
}
