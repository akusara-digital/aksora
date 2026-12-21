"use client";

import Link from "next/link";
import {
  Play,
  Bug,
  Clock,
  Star,
  FolderSimple,
} from "@phosphor-icons/react";
import { formatDuration } from "@/lib/utils";
import type {
  OverviewBugItem,
  OverviewTestRunItem,
  OverviewProjectItem,
  OverviewWorkLogItem,
} from "@/lib/data/data-dashboard-overview";

// 1. Left Card: Recent Activity, Work Logs & Bugs Table
export function RecentActivityTableCard({
  runs,
  bugs,
  workLogs = [],
}: {
  runs: OverviewTestRunItem[];
  bugs: OverviewBugItem[];
  workLogs?: OverviewWorkLogItem[];
}) {
  // Combine real runs, recent work logs, and bugs for a complete daily report snapshot
  const items = [
    ...runs.slice(0, 2).map((r) => ({
      type: "run" as const,
      id: r.id,
      trackingNo: `#${r.code}`,
      title: r.project ? `${r.project} Execution` : `Run #${r.id}`,
      project: r.project || "Default",
      status: r.status === "passed" ? "Passed" : "Failed",
      statusColor:
        r.status === "passed"
          ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800"
          : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800",
      metric: `${r.passed}/${r.total} cases`,
      href: "/test-execution",
    })),
    ...workLogs.slice(0, 3).map((w) => ({
      type: "worklog" as const,
      id: w.id,
      trackingNo: `LOG-${w.id}`,
      title: w.description || "Daily work log",
      project: w.project || "General",
      status: w.category || "Work",
      statusColor:
        "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800",
      metric: `${formatDuration(w.durationMinutes)} · ${w.date}`,
      href: `/work-logs?viewId=${w.id}`,
    })),
    ...bugs.slice(0, 4).map((b) => ({
      type: "bug" as const,
      id: b.id,
      trackingNo: `#${b.code}`,
      title: b.title,
      project: b.project || "Default",
      status: b.severity.toUpperCase(),
      statusColor:
        b.severity === "critical"
          ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
          : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
      metric: b.timeAgo,
      href: `/bugs?viewId=${b.id}`,
    })),
  ].slice(0, 6);

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 transition-colors">
      {/* Header matching Group 659 */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Daily Activity, Bugs &amp; Runs</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Recent daily work logs, defects, and test runs</p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/work-logs"
            className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
          >
            Work Logs
          </Link>
          <Link
            href="/bugs"
            className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
          >
            All Bugs
          </Link>
        </div>
      </div>

      {/* Table matching Recent Orders in Group 659 */}
      <div className="overflow-x-auto">
        {items.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No test runs or bugs recorded yet. Start your first execution run to see live tracking here.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 pb-2 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                <th className="pb-3 font-semibold">Tracking no</th>
                <th className="pb-3 font-semibold">Item Name</th>
                <th className="pb-3 font-semibold">Project</th>
                <th className="pb-3 font-semibold text-center">Status</th>
                <th className="pb-3 font-semibold text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/60">
              {items.map((item) => (
                <tr key={item.trackingNo} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition">
                  <td className="py-3 font-mono font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                    {item.trackingNo}
                  </td>
                  <td className="py-3 pr-4 max-w-xs">
                    <Link href={item.href} className="flex items-center gap-2.5 truncate hover:text-blue-600 transition">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {item.type === "run" ? (
                          <Play size={13} weight="fill" />
                        ) : item.type === "worklog" ? (
                          <Clock size={14} weight="bold" className="text-indigo-500" />
                        ) : (
                          <Bug size={14} weight="bold" className="text-rose-500" />
                        )}
                      </div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{item.title}</span>
                    </Link>
                  </td>
                  <td className="py-3 text-slate-600 dark:text-slate-400 font-medium whitespace-nowrap">
                    {item.project}
                  </td>
                  <td className="py-3 text-center whitespace-nowrap">
                    <span className={`inline-block rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${item.statusColor}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="py-3 text-right font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {item.metric}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// 2. Right Card: Top Projects & Health (matching Top selling Products in Group 659)
export function TopProjectsCard({ projects }: { projects: OverviewProjectItem[] }) {
  const displayProjects = projects.slice(0, 4);

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 transition-colors">
      {/* Header matching Group 659 */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Top Projects &amp; Health</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Active workspaces and quality rating</p>
        </div>
        <Link
          href="/projects"
          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
        >
          View all
        </Link>
      </div>

      {/* List matching Top selling Products in Group 659 */}
      <div className="space-y-4">
        {displayProjects.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No projects found. Create a project to monitor health metrics here.
          </div>
        ) : (
          displayProjects.map((p, idx) => {
            const colors = [
              "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300",
              "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300",
              "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300",
              "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300",
            ];
            const colorClass = colors[idx % colors.length];

            return (
              <div
                key={p.name}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800/80 p-3 bg-slate-50/40 dark:bg-slate-900/40 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
              >
                {/* Thumbnail + Title + 5 Star Rating */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-2xs ${colorClass}`}>
                    <FolderSimple size={22} weight="bold" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {p.name}
                    </h4>
                    {/* 5 Stars Rating matching Group 659 */}
                    <div className="mt-1 flex items-center gap-0.5 text-amber-400">
                      <Star size={12} weight="fill" />
                      <Star size={12} weight="fill" />
                      <Star size={12} weight="fill" />
                      <Star size={12} weight="fill" />
                      <Star size={12} weight={p.openBugs === 0 ? "fill" : "regular"} className={p.openBugs === 0 ? "text-amber-400" : "text-slate-300 dark:text-slate-600"} />
                    </div>
                  </div>
                </div>

                {/* Stat on the right */}
                <div className="text-right shrink-0">
                  <span className="text-sm font-extrabold text-slate-950 dark:text-white tabular-nums">
                    {p.openBugs > 0
                      ? `${p.openBugs} bugs`
                      : p.testCases > 0
                        ? `${p.testCases} cases`
                        : p.workLogMinutes > 0
                          ? formatDuration(p.workLogMinutes)
                          : "0 items"}
                  </span>
                  <span className="block text-[10px] text-slate-400 font-medium">
                    {p.workLogMinutes > 0
                      ? `${formatDuration(p.workLogMinutes)} logged`
                      : `${p.passRate}% health`}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
