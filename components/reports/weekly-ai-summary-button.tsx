"use client";

import { useState } from "react";
import { Sparkle, Copy, Check } from "@phosphor-icons/react";
import { ModalShell } from "@/components/ui/modal-shell";
import { toast } from "@/components/ui/toast";
import { isAiConfigured, getActiveAiCredentials } from "@/lib/ai-keys";
import { AiUnconfiguredModal } from "@/components/shared/ai-unconfigured-modal";
import type { WeeklyReportData } from "@/app/weekly-report/report-types";

// Builds a compact text digest from data already loaded on the page (no extra table scans).
function buildDigest(report: WeeklyReportData): string {
  const s = report.summary;
  const bugs = report.newBugs.slice(0, 15).map((b) => `- [${b.severity}] ${b.title} (${b.project || "-"}, ${b.status})`).join("\n");
  const sev = report.bugsBySeverity.map((x) => `${x.name}: ${x.count}`).join(", ");
  const proj = report.bugsByProject.slice(0, 8).map((x) => `${x.name}: ${x.count}`).join(", ");
  return [
    `Period: ${report.period.from} to ${report.period.to}`,
    `Bugs: ${s.newBugs} new, ${s.closedBugs} closed, ${s.openBugs} open`,
    `Tasks: ${s.newTasks} new, ${s.doneTasks} done, ${s.openTasks} open`,
    `Test sessions: ${s.sessions}, cases run: ${s.testCasesRun}, pass rate: ${s.passRate ?? "n/a"}%`,
    `Bugs by severity: ${sev || "none"}`,
    `Bugs by project: ${proj || "none"}`,
    `New bugs:\n${bugs || "none"}`,
  ].join("\n");
}

export function WeeklyAiSummaryButton({ report }: { report: WeeklyReportData | null }) {
  const [loading, setLoading] = useState(false);
  const [showUnconfigured, setShowUnconfigured] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleGenerate = async () => {
    if (!report) return;
    if (!isAiConfigured()) {
      setShowUnconfigured(true);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/ai/qa-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "weekly_summary",
          payload: { digest: buildDigest(report) },
          ai: getActiveAiCredentials(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Summary failed");
      setSummary(String(json.data?.summary || ""));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Summary failed", "error");
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!summary) return;
    await navigator.clipboard.writeText(summary).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleGenerate}
        disabled={loading || !report}
        className="flex h-9 items-center gap-2 border border-blue-200 bg-blue-50/80 px-3 text-xs font-bold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50 print:hidden"
      >
        <Sparkle size={15} weight="bold" className={loading ? "animate-spin" : undefined} />
        {loading ? "Writing summary..." : "AI summary"}
      </button>

      <ModalShell
        isOpen={summary !== null}
        onClose={() => setSummary(null)}
        title="Weekly summary (AI draft)"
        description="Review before sharing. Numbers come from this report."
        maxWidth="xl"
        footer={
          <div className="flex w-full justify-end gap-2">
            <button type="button" onClick={copy} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50">
              {copied ? <Check size={14} weight="bold" /> : <Copy size={14} weight="bold" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" onClick={() => setSummary(null)} className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800">
              Close
            </button>
          </div>
        }
      >
        <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800">{summary}</p>
      </ModalShell>

      <AiUnconfiguredModal isOpen={showUnconfigured} onClose={() => setShowUnconfigured(false)} featureName="AI Weekly Summary" />
    </>
  );
}
