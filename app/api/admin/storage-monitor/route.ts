import { NextResponse } from "next/server";
import { list } from "@vercel/blob";
import { getCurrentUser } from "@/lib/auth";
import { db, getDbHealthInfo } from "@/lib/db";
import { isPlatformOwnerEmail } from "@/lib/platform-owner";

export const dynamic = "force-dynamic";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? Math.round(val) : Math.round(val * 10) / 10} ${units[idx]}`;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPlatformOwnerEmail(user.email)) {
    return NextResponse.json({ error: "Forbidden: restricted to platform owner." }, { status: 403 });
  }

  const start = Date.now();
  const dbHealth = await getDbHealthInfo();
  const dbLatencyMs = Date.now() - start;

  let topTables: Array<{ name: string; bytes: number; formatted: string; rows: number }> = [];
  try {
    const rows = await db.query<{ name: string; bytes: string; formatted: string; rows: string }>(
      `SELECT relname as name,
              pg_total_relation_size(relid) as bytes,
              pg_size_pretty(pg_total_relation_size(relid)) as formatted,
              n_live_tup as rows
       FROM pg_stat_user_tables
       ORDER BY pg_total_relation_size(relid) DESC
       LIMIT 15`,
    );
    topTables = rows.map((r) => ({
      name: r.name,
      bytes: Number(r.bytes || 0),
      formatted: r.formatted || formatBytes(Number(r.bytes || 0)),
      rows: Number(r.rows || 0),
    }));
  } catch {
    topTables = [];
  }

  let platformTotals = { workspaces: 0, users: 0, bugs: 0, testCases: 0, attachments: 0 };
  try {
    const [wsRow, userRow, bugRow, tcRow, attRow] = await Promise.all([
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "Workspace" WHERE "deletedAt" IS NULL`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "User" WHERE "deletedAt" IS NULL`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "Bug" WHERE "deletedAt" IS NULL`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "TestCase" WHERE "deletedAt" IS NULL`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "Attachment"`),
    ]);
    platformTotals = {
      workspaces: Number(wsRow?.c || 0),
      users: Number(userRow?.c || 0),
      bugs: Number(bugRow?.c || 0),
      testCases: Number(tcRow?.c || 0),
      attachments: Number(attRow?.c || 0),
    };
  } catch {
    // non-blocking
  }

  const blobConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
  let blobStorage: {
    configured: boolean;
    objectCount: number;
    usedBytes: number;
    formatted: string;
    hasMore: boolean;
    error?: string;
  } = {
    configured: blobConfigured,
    objectCount: 0,
    usedBytes: 0,
    formatted: "0 B",
    hasMore: false,
  };

  if (blobConfigured) {
    try {
      const result = await list({ limit: 1000 });
      const totalBytes = result.blobs.reduce((sum, item) => sum + (item.size || 0), 0);
      blobStorage = {
        configured: true,
        objectCount: result.blobs.length,
        usedBytes: totalBytes,
        formatted: formatBytes(totalBytes),
        hasMore: Boolean(result.hasMore),
      };
    } catch (err) {
      blobStorage = {
        configured: true,
        objectCount: 0,
        usedBytes: 0,
        formatted: "Unavailable",
        hasMore: false,
        error: err instanceof Error ? err.message : "Failed to query Vercel Blob",
      };
    }
  }

  const mem = process.memoryUsage();
  const runtime = {
    env: process.env.VERCEL_ENV || process.env.NODE_ENV || "development",
    isVercel: process.env.VERCEL === "1",
    region: process.env.VERCEL_REGION || "local",
    commitSha: process.env.VERCEL_GIT_COMMIT_SHA ? process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : null,
    uptimeSeconds: Math.floor(process.uptime()),
    memory: {
      rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
      heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10,
    },
  };

  const hasSecret = Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
  const hasSiteKey = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const envChecks = [
    { key: "DATABASE_URL", label: "PostgreSQL Connection", status: process.env.DATABASE_URL?.trim() ? "configured" : "missing" },
    { key: "AUTH_SECRET", label: "Session Signing Secret", status: process.env.AUTH_SECRET?.trim() ? "configured" : "missing" },
    { key: "VAULT_ENCRYPTION_KEY", label: "Vault / Tracker Encryption", status: process.env.VAULT_ENCRYPTION_KEY?.trim() ? "configured" : "missing" },
    { key: "GOOGLE_CLIENT_ID", label: "Google OAuth SSO", status: process.env.GOOGLE_CLIENT_ID?.trim() ? "configured" : "missing" },
    { key: "BLOB_READ_WRITE_TOKEN", label: "Vercel Blob Storage", status: blobConfigured ? "configured" : "missing" },
    { key: "RESEND_API_KEY", label: "Transactional Email (Resend)", status: process.env.RESEND_API_KEY?.trim() ? "configured" : "missing" },
    {
      key: "TURNSTILE",
      label: "Cloudflare Turnstile (Secret + Site Key)",
      status: hasSecret && hasSiteKey ? "configured" : hasSecret || hasSiteKey ? "partial" : "missing",
    },
  ] as const;

  let cleanupSummary = {
    softDeletedTotal: 0,
    softDeletedOver30d: 0,
    inlineBase64Bugs: 0,
  };
  try {
    const [bugDel, tcDel, taskDel, bugOld, tcOld, taskOld, inlineRow] = await Promise.all([
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "Bug" WHERE "deletedAt" IS NOT NULL`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "TestCase" WHERE "deletedAt" IS NOT NULL`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "Task" WHERE "deletedAt" IS NOT NULL`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "Bug" WHERE "deletedAt" IS NOT NULL AND "deletedAt" < NOW() - INTERVAL '30 days'`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "TestCase" WHERE "deletedAt" IS NOT NULL AND "deletedAt" < NOW() - INTERVAL '30 days'`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "Task" WHERE "deletedAt" IS NOT NULL AND "deletedAt" < NOW() - INTERVAL '30 days'`),
      db.get<{ c: number }>(`SELECT COUNT(*)::int as c FROM "Bug" WHERE "deletedAt" IS NULL AND "evidence" LIKE 'data:image/%'`),
    ]);
    cleanupSummary = {
      softDeletedTotal: Number(bugDel?.c || 0) + Number(tcDel?.c || 0) + Number(taskDel?.c || 0),
      softDeletedOver30d: Number(bugOld?.c || 0) + Number(tcOld?.c || 0) + Number(taskOld?.c || 0),
      inlineBase64Bugs: Number(inlineRow?.c || 0),
    };
  } catch {
    // non-blocking
  }

  let aiUsageTop: Array<{ workspace: string; calls: number; tokens: number; failures: number }> = [];
  try {
    aiUsageTop = await db.query<{ workspace: string; calls: number; tokens: number; failures: number }>(
      `SELECT COALESCE(w."name", 'Unassigned') AS "workspace",
              COUNT(*)::int AS "calls",
              COALESCE(SUM(a."promptTokens" + a."completionTokens"), 0)::int AS "tokens",
              COALESCE(SUM(CASE WHEN a."success" = 1 THEN 0 ELSE 1 END), 0)::int AS "failures"
       FROM "AiUsageLog" a
       LEFT JOIN "Workspace" w ON w."id" = a."workspaceId"
       WHERE a."createdAt" >= NOW() - INTERVAL '30 days'
       GROUP BY 1
       ORDER BY "tokens" DESC
       LIMIT 8`,
    );
  } catch {
    aiUsageTop = [];
  }

  let failingWebhooks: Array<{ id: number; url: string; lastStatus: number | null; failureCount: number; lastTriggeredAt: string | null }> = [];
  try {
    failingWebhooks = await db.query<{ id: number; url: string; lastStatus: number | null; failureCount: number; lastTriggeredAt: string | null }>(
      `SELECT "id", "url", "lastStatus", "failureCount", "lastTriggeredAt"
       FROM "Webhook"
       WHERE "failureCount" > 0 OR ("lastStatus" IS NOT NULL AND "lastStatus" >= 400)
       ORDER BY "failureCount" DESC, "lastTriggeredAt" DESC NULLS LAST
       LIMIT 10`,
    );
  } catch {
    failingWebhooks = [];
  }

  return NextResponse.json(
    {
      data: {
        checkedAt: new Date().toISOString(),
        database: {
          latencyMs: dbLatencyMs,
          ...dbHealth,
          topTables,
        },
        blob: blobStorage,
        runtime,
        totals: platformTotals,
        envChecks,
        cleanupSummary,
        aiUsageTop,
        failingWebhooks,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
