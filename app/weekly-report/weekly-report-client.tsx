"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { CustomSelect } from "@/components/ui/custom-select";
import { InlineAlert } from "@/components/ui/inline-alert";
import { toast } from "@/components/ui/toast";
import { cn, formatDate, formatDisplayText, formatDuration } from "@/lib/utils";
import { humanizeErrorMessage } from "@/lib/error-utils";
import {
  ChartLineUp,
  CaretLeft,
  CaretRight,
  Copy,
  Check,
  Printer,
} from "@phosphor-icons/react";
import { getMonday, getSunday, toDateStr } from "./report-utils";
import type { WeeklyReportData } from "./report-types";

type PeriodMode = "weekly" | "monthly";

function getMonthBounds(anchor: Date): { from: Date; to: Date } {
  const from = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const to = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  return { from, to };
}

function formatHoursShort(minutes: number): string {
  if (!minutes || minutes <= 0) return "0h";
  const hrs = minutes / 60;
  return Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
}

export function WeeklyReportClient({ initialReport }: { initialReport: WeeklyReportData | null }) {
  const [report, setReport] = useState<WeeklyReportData | null>(initialReport);
  const [loading, setLoading] = useState(!initialReport);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<PeriodMode>("weekly");
  const [anchor, setAnchor] = useState<Date>(() => getMonday(new Date()));
  const [project, setProject] = useState<string>("all");
  const [copied, setCopied] = useState(false);

  const { fromDate, toDate, periodLabel, isCurrentPeriod } = useMemo(() => {
    const now = new Date();
    if (mode === "monthly") {
      const { from, to } = getMonthBounds(anchor);
      const label = from.toLocaleDateString("en-US", { month: "long", year: "numeric" });
      const isCurr = from.getFullYear() === now.getFullYear() && from.getMonth() === now.getMonth();
      return { fromDate: from, toDate: to, periodLabel: label, isCurrentPeriod: isCurr };
    }
    const from = getMonday(anchor);
    const to = getSunday(from);
    const label = `${formatDate(toDateStr(from))} – ${formatDate(toDateStr(to))}`;
    const isCurr = toDateStr(from) === toDateStr(getMonday(now));
    return { fromDate: from, toDate: to, periodLabel: label, isCurrentPeriod: isCurr };
  }, [anchor, mode]);

  const fetchReport = useCallback(async (from: Date, to: Date, selectedProject: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        from: toDateStr(from),
        to: toDateStr(to),
      });
      if (selectedProject && selectedProject !== "all") {
        params.set("project", selectedProject);
      }
      const response = await fetch(`/api/weekly-report?${params.toString()}`);
      const contentType = response.headers.get("content-type") || "";
      const payload = contentType.includes("application/json")
        ? await response.json().catch(() => null)
        : null;
      if (!response.ok || !payload) {
        throw new Error(payload?.error || "Unable to load report right now.");
      }
      setReport(payload as WeeklyReportData);
    } catch (err) {
      setError(humanizeErrorMessage(err, "Unable to load report right now."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchReport(fromDate, toDate, project);
  }, [fromDate, toDate, project, fetchReport]);

  const handleStep = (delta: -1 | 1) => {
    setAnchor((prev) => {
      const d = new Date(prev);
      if (mode === "monthly") {
        d.setMonth(d.getMonth() + delta, 1);
      } else {
        d.setDate(d.getDate() + delta * 7);
      }
      return d;
    });
  };

  const handleJumpCurrent = () => {
    const now = new Date();
    setAnchor(mode === "monthly" ? new Date(now.getFullYear(), now.getMonth(), 1) : getMonday(now));
  };

  const handleModeChange = (nextMode: PeriodMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setAnchor((prev) =>
      nextMode === "monthly"
        ? new Date(prev.getFullYear(), prev.getMonth(), 1)
        : getMonday(prev)
    );
  };

  const projectOptions = useMemo(() => {
    const list = report?.availableProjects ?? [];
    return [
      { value: "all", label: "All Projects" },
      ...list.map((name) => ({ value: name, label: name })),
    ];
  }, [report?.availableProjects]);

  const handleCopySummary = async () => {
    if (!report) return;
    const { summary, workLogByProject = [], newBugs, newTasks } = report;
    const totalMins = summary.totalWorkMinutes ?? 0;
    const lines: string[] = [
      `${mode === "monthly" ? "Monthly" : "Weekly"} Report — ${periodLabel}${project !== "all" ? ` (${project})` : ""}`,
      `Hours Logged: ${formatHoursShort(totalMins)} (${summary.workingDays ?? 0} working days, ${summary.totalWorkEntries ?? 0} entries)`,
      `Bugs: ${summary.newBugs} new | ${summary.closedBugs} closed | ${summary.openBugs} open`,
      `Testing: ${summary.testCasesCreated ?? 0} cases created | ${summary.testCasesRun} executed${summary.passRate !== null ? ` | ${summary.passRate}% pass rate` : ""}`,
      `Tasks: ${summary.doneTasks} done | ${summary.openTasks} open`,
    ];

    if (workLogByProject.length > 0) {
      lines.push("", "Work Breakdown by Project:");
      for (const row of workLogByProject) {
        const note = row.highlights.length > 0 ? ` — ${row.highlights.slice(0, 2).join("; ")}` : "";
        lines.push(`- ${row.project}: ${formatDuration(row.totalMinutes)} (${row.sharePercent}%, ${row.daysCount}d)${note}`);
      }
    }

    if (newBugs.length > 0) {
      lines.push("", `Bugs Logged (${newBugs.length}):`);
      for (const b of newBugs.slice(0, 10)) {
        const ticket = b.externalTicket ? ` [${b.externalTicket}]` : "";
        lines.push(`- [${b.project || "-"}] ${b.title} (${b.priority || "-"} · ${formatDisplayText(b.status)})${ticket}`);
      }
      if (newBugs.length > 10) lines.push(`  ...and ${newBugs.length - 10} more`);
    }

    if (newTasks.length > 0) {
      lines.push("", `Tasks (${newTasks.length}):`);
      for (const t of newTasks.slice(0, 10)) {
        lines.push(`- [${t.project || "-"}] ${t.title} (${formatDisplayText(t.status)})`);
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      toast("Report summary copied to clipboard", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Failed to copy summary", "error");
    }
  };

  const summary = report?.summary;
  const workLogByProject = report?.workLogByProject ?? [];
  const newBugs = report?.newBugs ?? [];
  const newTasks = report?.newTasks ?? [];
  const sessions = report?.sessions ?? [];
  const totalWorkMinutes = summary?.totalWorkMinutes ?? 0;

  return (
    <PageShell
      icon={<ChartLineUp size={22} weight="bold" />}
      title="Reports"
      description="Consolidated work logs, bugs, test cases, and task progress by week or month."
      crumbs={[{ label: "Reports" }]}
      actions={
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex h-9 items-center rounded-lg bg-gray-100 p-0.5">
            {(["weekly", "monthly"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleModeChange(m)}
                className={cn(
                  "h-8 rounded-md px-3 text-xs font-semibold capitalize transition",
                  mode === m ? "bg-blue-600 text-white" : "text-gray-600 hover:text-gray-900"
                )}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white">
            <button
              type="button"
              aria-label="Previous period"
              onClick={() => handleStep(-1)}
              className="flex h-9 w-8 items-center justify-center border-r border-gray-200 text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
            >
              <CaretLeft size={13} weight="bold" />
            </button>
            <span className="min-w-[148px] px-3 text-center text-xs font-semibold text-gray-800">
              {periodLabel}
            </span>
            <button
              type="button"
              aria-label="Next period"
              onClick={() => handleStep(1)}
              className="flex h-9 w-8 items-center justify-center border-l border-gray-200 text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
            >
              <CaretRight size={13} weight="bold" />
            </button>
          </div>

          {!isCurrentPeriod && (
            <button
              type="button"
              onClick={handleJumpCurrent}
              className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Current
            </button>
          )}

          <CustomSelect
            value={project}
            onChange={(val) => setProject(val || "all")}
            options={projectOptions}
            className="h-9 min-w-[160px] rounded-lg border-gray-200 px-3 text-xs font-semibold text-gray-700"
          />

          <button
            type="button"
            onClick={handleCopySummary}
            disabled={!report}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
          >
            {copied ? <Check size={14} weight="bold" className="text-emerald-600" /> : <Copy size={14} weight="bold" />}
            {copied ? "Copied" : "Copy Summary"}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            <Printer size={14} weight="bold" />
            Print / PDF
          </button>
        </div>
      }
    >
      {error && (
        <InlineAlert
          variant="error"
          title="Unable to load report"
          message={error}
        />
      )}

      {loading && !report ? (
        <div className="space-y-4 animate-pulse">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[...Array(4)].map((_, i) => <div key={i} className="h-24 rounded-lg border border-gray-200 bg-gray-50" />)}
          </div>
          <div className="h-56 rounded-lg border border-gray-200 bg-gray-50" />
          <div className="h-56 rounded-lg border border-gray-200 bg-gray-50" />
        </div>
      ) : summary ? (
        <div className={cn("space-y-5 transition-opacity", loading && "opacity-60")}>
          {/* 4 Solid Flat KPI Cards */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Hours Logged</p>
              <p className="mt-1.5 text-2xl font-bold text-gray-900">{formatHoursShort(totalWorkMinutes)}</p>
              <p className="mt-1 text-xs text-gray-500">
                {summary.workingDays ?? 0} working day{(summary.workingDays ?? 0) === 1 ? "" : "s"} · {summary.totalWorkEntries ?? 0} log{(summary.totalWorkEntries ?? 0) === 1 ? "" : "s"}
              </p>
            </div>

            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Bugs</p>
              <p className="mt-1.5 text-2xl font-bold text-gray-900">{summary.newBugs} <span className="text-sm font-medium text-gray-400">new</span></p>
              <p className="mt-1 text-xs text-gray-500">
                {summary.closedBugs} closed · {summary.openBugs} open
              </p>
            </div>

            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Test Cases &amp; Runs</p>
              <p className="mt-1.5 text-2xl font-bold text-gray-900">
                {summary.testCasesRun} <span className="text-sm font-medium text-gray-400">run</span>
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {summary.testCasesCreated ?? 0} created · {summary.passRate !== null ? `${summary.passRate}% pass rate` : `${summary.sessions} sessions`}
              </p>
            </div>

            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Tasks</p>
              <p className="mt-1.5 text-2xl font-bold text-gray-900">{summary.doneTasks} <span className="text-sm font-medium text-gray-400">done</span></p>
              <p className="mt-1 text-xs text-gray-500">
                {summary.newTasks} created · {summary.openTasks} open
              </p>
            </div>
          </div>

          {/* Section 1: Work Log Breakdown by Project */}
          <section className="overflow-hidden rounded-lg border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-gray-900">Work Log Breakdown by Project</h2>
                <p className="text-xs text-gray-500">Time allocation recorded in Daily Work during {periodLabel}.</p>
              </div>
              <Link href="/work-logs" className="text-xs font-semibold text-blue-600 hover:text-blue-700 print:hidden">
                Open Daily Work →
              </Link>
            </div>

            {workLogByProject.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-gray-500">
                No work logs recorded in this period.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-gray-200 bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="px-4 py-2.5">Project</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Duration</th>
                      <th className="px-4 py-2.5 w-44">Share</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Days</th>
                      <th className="px-4 py-2.5">Key Activities</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {workLogByProject.map((row) => (
                      <tr key={row.project} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">{row.project}</td>
                        <td className="px-4 py-3 font-semibold text-gray-800 whitespace-nowrap">
                          {formatDuration(row.totalMinutes)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                              <div
                                className="h-full rounded-full bg-blue-600"
                                style={{ width: `${Math.min(100, row.sharePercent)}%` }}
                              />
                            </div>
                            <span className="w-9 text-right font-medium text-gray-600">{row.sharePercent}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {row.daysCount}d ({row.entriesCount})
                        </td>
                        <td className="px-4 py-3 text-gray-600">
                          {row.highlights.length > 0 ? row.highlights.join(" · ") : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-gray-200 bg-gray-50 font-semibold text-gray-900">
                    <tr>
                      <td className="px-4 py-2.5">Total</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">{formatDuration(totalWorkMinutes)}</td>
                      <td className="px-4 py-2.5">100%</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {summary.workingDays ?? 0}d ({summary.totalWorkEntries ?? 0})
                      </td>
                      <td className="px-4 py-2.5 text-gray-500 font-normal">
                        {workLogByProject.length} project{workLogByProject.length === 1 ? "" : "s"}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* Section 2: Bugs Activity */}
          <section className="overflow-hidden rounded-lg border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-gray-900">Bugs Logged ({newBugs.length})</h2>
                <p className="text-xs text-gray-500">Defects reported in {periodLabel}.</p>
              </div>
              <Link href="/bugs" className="text-xs font-semibold text-blue-600 hover:text-blue-700 print:hidden">
                Open Bugs →
              </Link>
            </div>

            {newBugs.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-gray-500">
                No bugs reported in this period.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-gray-200 bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="px-4 py-2.5 whitespace-nowrap">Code</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Project</th>
                      <th className="px-4 py-2.5">Title</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Priority</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Status</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Jira</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {newBugs.map((bug) => (
                      <tr key={bug.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5 font-mono text-[11px] text-gray-500 whitespace-nowrap">{bug.code}</td>
                        <td className="px-4 py-2.5 font-semibold text-blue-700 whitespace-nowrap">{bug.project || "-"}</td>
                        <td className="px-4 py-2.5 font-medium text-gray-900">
                          <Link href={`/bugs?view=${bug.id}`} className="hover:text-blue-600 hover:underline">
                            {bug.title}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-gray-700 whitespace-nowrap">{bug.priority || "-"}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="inline-flex rounded border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-semibold text-gray-700">
                            {formatDisplayText(bug.status)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-gray-600 whitespace-nowrap">
                          {bug.externalTicket || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section 3: Tasks & Test Runs */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="overflow-hidden rounded-lg border border-gray-200 bg-white">
              <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
                <h2 className="text-sm font-bold text-gray-900">Tasks ({newTasks.length})</h2>
                <Link href="/tasks" className="text-xs font-semibold text-blue-600 hover:text-blue-700 print:hidden">
                  Open Tasks →
                </Link>
              </div>
              {newTasks.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-gray-500">
                  No tasks created in this period.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {newTasks.slice(0, 12).map((task) => (
                    <div key={task.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50/80">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-gray-900">{task.title}</p>
                        <p className="text-[11px] text-gray-500">
                          {task.code} · {task.project || "-"}
                        </p>
                      </div>
                      <span className="shrink-0 rounded border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-semibold text-gray-700">
                        {formatDisplayText(task.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="overflow-hidden rounded-lg border border-gray-200 bg-white">
              <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
                <h2 className="text-sm font-bold text-gray-900">Test Execution ({sessions.length})</h2>
                <Link href="/test-execution" className="text-xs font-semibold text-blue-600 hover:text-blue-700 print:hidden">
                  Open Test Runs →
                </Link>
              </div>
              {sessions.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-gray-500">
                  No test sessions recorded in this period.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {sessions.slice(0, 12).map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50/80">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-gray-900">{s.scope || "Test Session"}</p>
                        <p className="text-[11px] text-gray-500">
                          {formatDate(s.date)} · {s.tester || "-"} · {s.passed}/{s.totalCases} passed
                        </p>
                      </div>
                      <span className="shrink-0 rounded border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-semibold text-gray-700">
                        {formatDisplayText(s.result)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </PageShell>
  );
}
