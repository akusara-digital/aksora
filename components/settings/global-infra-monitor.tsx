"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowsClockwise, Cloud, Cpu, Database, HardDrives, ShieldCheck, WarningCircle } from "@phosphor-icons/react";
import { InlineAlert } from "@/components/ui/inline-alert";
import {
  GlobalInfraExtraPanels,
  type AiUsageItem,
  type CleanupSummary,
  type EnvCheckItem,
  type FailingWebhookItem,
} from "@/components/settings/global-infra-panels";

interface StorageMonitorData {
  checkedAt: string;
  database: {
    latencyMs: number;
    conn: { total: number; idle: number; waiting: number; max: number } | null;
    storage: {
      usedBytes: number;
      formatted: string;
      limitBytes: number;
      percentUsed: number;
      remainingMb: number;
      status: "ok" | "warning" | "critical";
    };
    topTables: Array<{ name: string; bytes: number; formatted: string; rows: number }>;
  };
  blob: {
    configured: boolean;
    objectCount: number;
    usedBytes: number;
    formatted: string;
    hasMore: boolean;
    error?: string;
  };
  runtime: {
    env: string;
    isVercel: boolean;
    region: string;
    commitSha: string | null;
    uptimeSeconds: number;
    memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
  };
  totals: {
    workspaces: number;
    users: number;
    bugs: number;
    testCases: number;
    attachments: number;
  };
  envChecks?: EnvCheckItem[];
  cleanupSummary?: CleanupSummary;
  aiUsageTop?: AiUsageItem[];
  failingWebhooks?: FailingWebhookItem[];
}

export function GlobalInfraMonitor() {
  const [data, setData] = useState<StorageMonitorData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/storage-monitor", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to load infrastructure diagnostics.");
      setData(json.data || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load infrastructure diagnostics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dbStatusColor =
    data?.database.storage.status === "critical"
      ? "bg-rose-600"
      : data?.database.storage.status === "warning"
      ? "bg-amber-500"
      : "bg-emerald-600";

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Infrastructure &amp; Storage Telemetry</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Live PostgreSQL capacity, Vercel Blob footprint, and runtime diagnostics.
            {data?.checkedAt ? ` Last checked ${new Date(data.checkedAt).toLocaleTimeString()}.` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/settings/admin-dashboard"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <ShieldCheck size={14} weight="bold" className="text-blue-600" />
            <span>Admin Dashboard</span>
          </Link>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise size={14} weight="bold" className={loading ? "animate-spin text-blue-600" : ""} />
            <span>{loading ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {error && <InlineAlert variant="error" message={error} />}

      {loading && !data ? (
        <div className="grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-lg border border-slate-200 bg-slate-100" />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {/* PostgreSQL Card */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <Database size={16} weight="bold" className="text-blue-600" />
                  PostgreSQL Storage
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  {data.database.latencyMs} ms
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-extrabold text-slate-900">{data.database.storage.formatted}</span>
                <span className="text-xs text-slate-500">of 512 MB ({data.database.storage.percentUsed}%)</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full transition-all ${dbStatusColor}`}
                  style={{ width: `${Math.min(100, Math.max(2, data.database.storage.percentUsed))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                <span>Remaining: {data.database.storage.remainingMb} MB</span>
                {data.database.conn && (
                  <span>
                    Pool: {data.database.conn.total}/{data.database.conn.max} (idle {data.database.conn.idle})
                  </span>
                )}
              </div>
            </div>

            {/* Vercel Blob Card */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <HardDrives size={16} weight="bold" className="text-indigo-600" />
                  Vercel Blob Storage
                </span>
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    data.blob.configured ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {data.blob.configured ? "Connected" : "Not Configured"}
                </span>
              </div>
              {data.blob.configured ? (
                <>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-extrabold text-slate-900">{data.blob.formatted}</span>
                    <span className="text-xs text-slate-500">
                      {data.blob.objectCount}
                      {data.blob.hasMore ? "+" : ""} objects
                    </span>
                  </div>
                  {data.blob.error ? (
                    <p className="flex items-center gap-1.5 text-[11px] text-rose-600">
                      <WarningCircle size={13} weight="bold" />
                      <span>{data.blob.error}</span>
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Active upload store for evidence screenshots and attachments.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed">
                  `BLOB_READ_WRITE_TOKEN` is not set. Uploads fall back to local storage or inline database URLs.
                </p>
              )}
            </div>

            {/* Vercel Runtime Card */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <Cloud size={16} weight="bold" className="text-sky-600" />
                  Vercel Runtime
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                  {data.runtime.env}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-extrabold text-slate-900">{data.runtime.memory.rssMb} MB</span>
                <span className="text-xs text-slate-500">
                  Heap {data.runtime.memory.heapUsedMb}/{data.runtime.memory.heapTotalMb} MB
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                <span className="inline-flex items-center gap-1">
                  <Cpu size={13} weight="bold" />
                  Region: {data.runtime.region}
                </span>
                <span>{data.runtime.commitSha ? `Commit ${data.runtime.commitSha}` : `Uptime ${data.runtime.uptimeSeconds}s`}</span>
              </div>
            </div>
          </div>

          {/* Platform Counts */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: "Workspaces", value: data.totals.workspaces },
              { label: "Users", value: data.totals.users },
              { label: "Bugs", value: data.totals.bugs },
              { label: "Test Cases", value: data.totals.testCases },
              { label: "Attachments", value: data.totals.attachments },
            ].map((stat) => (
              <div key={stat.label} className="rounded-lg border border-slate-200 bg-white p-4 shadow-2xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{stat.label}</div>
                <div className="mt-1 text-xl font-extrabold text-slate-900">{stat.value.toLocaleString()}</div>
              </div>
            ))}
          </div>

          {/* Largest Tables */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">Largest Database Tables</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5">Table</th>
                    <th className="px-5 py-2.5 text-right">Estimated Rows</th>
                    <th className="px-5 py-2.5 text-right">Total Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {data.database.topTables.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-5 py-6 text-center text-slate-400">
                        No table statistics available.
                      </td>
                    </tr>
                  ) : (
                    data.database.topTables.map((t) => (
                      <tr key={t.name} className="hover:bg-slate-50/60">
                        <td className="px-5 py-2.5 font-mono font-semibold text-slate-800">{t.name}</td>
                        <td className="px-5 py-2.5 text-right">{t.rows.toLocaleString()}</td>
                        <td className="px-5 py-2.5 text-right font-semibold">{t.formatted}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <GlobalInfraExtraPanels
            envChecks={data.envChecks}
            cleanupSummary={data.cleanupSummary}
            aiUsageTop={data.aiUsageTop}
            failingWebhooks={data.failingWebhooks}
            onPurged={() => void load()}
          />
        </>
      ) : null}
    </div>
  );
}
