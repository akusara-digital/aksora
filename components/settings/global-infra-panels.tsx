"use client";

import { useState } from "react";
import { CheckCircle, Robot, Trash, WarningCircle, WebhooksLogo, XCircle } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";

export interface EnvCheckItem {
  key: string;
  label: string;
  status: "configured" | "partial" | "missing";
}

export interface CleanupSummary {
  softDeletedTotal: number;
  softDeletedOver30d: number;
  inlineBase64Bugs: number;
}

export interface AiUsageItem {
  workspace: string;
  calls: number;
  tokens: number;
  failures: number;
}

export interface FailingWebhookItem {
  id: number;
  url: string;
  lastStatus: number | null;
  failureCount: number;
  lastTriggeredAt: string | null;
}

export function GlobalInfraExtraPanels({
  envChecks = [],
  cleanupSummary,
  aiUsageTop = [],
  failingWebhooks = [],
  onPurged,
}: {
  envChecks?: EnvCheckItem[];
  cleanupSummary?: CleanupSummary;
  aiUsageTop?: AiUsageItem[];
  failingWebhooks?: FailingWebhookItem[];
  onPurged: () => void;
}) {
  const [purging, setPurging] = useState(false);

  const handlePurge = async () => {
    if (!cleanupSummary?.softDeletedOver30d || purging) return;
    setPurging(true);
    try {
      const res = await fetch("/api/admin/storage-monitor/purge", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Purge failed.");
      toast(`Purged ${json.data?.totalDeleted ?? 0} expired soft-deleted records.`, "success");
      onPurged();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Purge failed.", "error");
    } finally {
      setPurging(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Env Readiness + Cleanup Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Env & Security Readiness */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Environment &amp; Security Readiness</h3>
          <div className="divide-y divide-slate-100">
            {envChecks.map((item) => (
              <div key={item.key} className="flex items-center justify-between py-2 text-xs">
                <div>
                  <span className="font-mono font-semibold text-slate-800">{item.key}</span>
                  <span className="ml-2 text-slate-500">{item.label}</span>
                </div>
                {item.status === "configured" ? (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle size={12} weight="bold" /> Configured
                  </span>
                ) : item.status === "partial" ? (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                    <WarningCircle size={12} weight="bold" /> Partial
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                    <XCircle size={12} weight="bold" /> Missing
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Storage Cleanup & Footprint */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Storage Cleanup &amp; Footprint</h3>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-md border border-slate-100 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-500">Soft-Deleted</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  {(cleanupSummary?.softDeletedTotal ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="rounded-md border border-slate-100 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-500">Older &gt; 30d</div>
                <div className="mt-1 text-lg font-extrabold text-amber-700">
                  {(cleanupSummary?.softDeletedOver30d ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="rounded-md border border-slate-100 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-500">Inline Images</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  {(cleanupSummary?.inlineBase64Bugs ?? 0).toLocaleString()}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Permanently removes soft-deleted Bug, TestCase, Task, TestSuite, and TestPlan rows older than 30 days to reclaim PostgreSQL space.
            </p>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={purging || !cleanupSummary?.softDeletedOver30d}
              onClick={handlePurge}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash size={13} weight="bold" />
              <span>{purging ? "Purging..." : `Purge ${cleanupSummary?.softDeletedOver30d ?? 0} Expired Rows`}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Cross-Workspace AI Usage & Failing Webhooks */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
            <Robot size={15} weight="bold" className="text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">AI Usage by Workspace (30d)</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2">Workspace</th>
                  <th className="px-4 py-2 text-right">Calls</th>
                  <th className="px-4 py-2 text-right">Tokens</th>
                  <th className="px-4 py-2 text-right">Fails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {aiUsageTop.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-5 text-center text-slate-400">
                      No AI calls recorded in the last 30 days.
                    </td>
                  </tr>
                ) : (
                  aiUsageTop.map((row) => (
                    <tr key={row.workspace}>
                      <td className="px-4 py-2 font-semibold text-slate-800">{row.workspace}</td>
                      <td className="px-4 py-2 text-right">{row.calls.toLocaleString()}</td>
                      <td className="px-4 py-2 text-right font-mono">{row.tokens.toLocaleString()}</td>
                      <td className="px-4 py-2 text-right text-rose-600 font-semibold">{row.failures}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
            <WebhooksLogo size={15} weight="bold" className="text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">Failing Webhooks</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2">Endpoint</th>
                  <th className="px-4 py-2 text-right">Status</th>
                  <th className="px-4 py-2 text-right">Failures</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {failingWebhooks.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-5 text-center text-slate-400">
                      All registered webhooks are healthy.
                    </td>
                  </tr>
                ) : (
                  failingWebhooks.map((wh) => (
                    <tr key={wh.id}>
                      <td className="px-4 py-2 font-mono text-[11px] truncate max-w-[220px]" title={wh.url}>
                        {wh.url}
                      </td>
                      <td className="px-4 py-2 text-right font-semibold text-rose-600">
                        {wh.lastStatus ?? "ERR"}
                      </td>
                      <td className="px-4 py-2 text-right font-semibold">{wh.failureCount}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
