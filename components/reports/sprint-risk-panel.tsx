"use client";

import { cn } from "@/lib/utils";

export type SprintRiskData = {
  score: number;
  level: "Low" | "Medium" | "High";
  reasons: Array<{ points: number; label: string }>;
};

export type SprintCoverageData = {
  tasks: Array<{ id: number; title: string; covered: boolean }>;
  bugs: Array<{ id: number; title: string; covered: boolean }>;
  uncoveredCount: number;
};

const LEVEL_STYLE: Record<SprintRiskData["level"], string> = {
  Low: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Medium: "border-amber-200 bg-amber-50 text-amber-700",
  High: "border-rose-200 bg-rose-50 text-rose-700",
};

export function SprintRiskPanel({ risk, coverage }: { risk: SprintRiskData | null; coverage: SprintCoverageData | null }) {
  if (!risk) return null;
  const uncovered = coverage
    ? [
        ...coverage.tasks.filter((t) => !t.covered).map((t) => ({ kind: "Task", ...t })),
        ...coverage.bugs.filter((b) => !b.covered).map((b) => ({ kind: "Bug", ...b })),
      ]
    : [];

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Sprint risk</h3>
          <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-bold", LEVEL_STYLE[risk.level])}>
            {risk.level} · {risk.score}/100
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">Score is built from the reasons below. No AI is used.</p>
        {risk.reasons.length === 0 ? (
          <p className="mt-3 text-xs text-slate-600">No risk signals for this sprint.</p>
        ) : (
          <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
            {risk.reasons.map((r) => (
              <li key={r.label} className="flex justify-between gap-3">
                <span>{r.label}</span>
                <span className="font-bold text-slate-500">+{r.points}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">Test coverage gaps</h3>
        <p className="mt-1 text-[11px] text-slate-500">
          Counted only when a test case explicitly references the item (TC-### in Related Items, plus Task #id or Bug #id).
        </p>
        {!coverage || uncovered.length === 0 ? (
          <p className="mt-3 text-xs text-slate-600">Every task and bug in this sprint is referenced by a test case.</p>
        ) : (
          <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-xs text-slate-700">
            {uncovered.map((item) => (
              <li key={`${item.kind}-${item.id}`}>{item.kind} #{item.id} {item.title} <span className="text-rose-600">· no test case</span></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
