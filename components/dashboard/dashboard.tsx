"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { toast } from "@/components/ui/toast";
import { usePortalDropdown } from "@/hooks/use-portal-dropdown";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import {
  Plus,
  CaretDown,
  Note,
} from "@phosphor-icons/react";
import { DashboardKpiCards, type KpiData } from "@/components/dashboard/dashboard-kpi-cards";
import {
  TestExecutionTrendChart,
  TestCaseBreakdownChart,
  type ExecutionTrendPoint,
  type ResultBreakdownData,
} from "@/components/dashboard/dashboard-charts";
import {
  RecentActivityTableCard,
  TopProjectsCard,
} from "@/components/dashboard/dashboard-bottom-row";
import { TimesheetWidget } from "@/components/dashboard/timesheet-widget";
import { ResolutionRateMetric } from "@/components/dashboard/dashboard-stat-cards";
import { DashboardViewToggle } from "@/components/dashboard/dashboard-view-toggle";
import { formatDuration } from "@/lib/utils";
import type {
  OverviewDashboardData,
  OverviewBugItem,
  OverviewTestRunItem,
  OverviewProjectItem,
  OverviewWorkLogItem,
} from "@/lib/data/data-dashboard-overview";

const DashboardStandupModal = dynamic(
  () =>
    import("@/components/dashboard/dashboard-standup-modal").then(
      (module) => module.DashboardStandupModal
    ),
  { ssr: false, loading: () => null }
);

const QualityHealthScore = dynamic(
  () =>
    import("@/components/dashboard/quality-health-score").then(
      (module) => module.QualityHealthScore
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-24 rounded-xl border border-gray-200 bg-gray-50" />
    ),
  }
);

export type DashboardProps = {
  metrics?: { label: string; value: number; caption: string }[];
  distribution?: {
    tasks: { name: string; value: number }[];
    bugs: { name: string; value: number }[];
    bugByModule: { module: string; count: number }[];
  };
  recent?: {
    tasks: Array<{ id: number; code: string; title: string; priority: string; status: string }>;
    bugs: Array<{ id: number; code: string; title: string; severity: string; priority: string; status: string }>;
    testCases: Array<{ id: string | number; code: string; title: string; priority: string; status: string }>;
  };
  recentSessions?: Array<{
    id: number;
    date: string;
    tester: string;
    scope: string;
    totalCases: number;
    passed: number;
    failed: number;
    blocked: number;
    result: string;
  }>;
  activity?: Array<{
    id: number;
    entityType: string;
    entityId: string;
    action: string;
    summary: string;
    actor?: string;
    createdAt: string;
  }>;
  todayActivity?: Array<{ type: string; label: string; status: string }>;
  resolutionRate?: {
    current: number | null;
    previousWeek: number | null;
    delta: number | null;
  };
  qualityHealthScore?: {
    score: number;
    components: {
      resolutionRate: number | null;
      inverseCriticalRatio: number | null;
      testPassRate: number | null;
    };
  };
  overview?: OverviewDashboardData;
  [key: string]: unknown;
};

export function Dashboard(props: DashboardProps) {
  const [showStandup, setShowStandup] = useState(false);
  const [dateRangePreset, setDateRangePreset] = useState<"7d" | "30d" | "all">("7d");
  const {
    triggerRef: newRunTriggerRef,
    menuRef: newRunMenuRef,
    ready: newRunReady,
    portalStyle: newRunPortalStyle,
    toggle: toggleNewRunMenu,
    close: closeNewRunMenu,
  } = usePortalDropdown({
    align: "right",
    width: 192,
    estHeight: 140,
    offset: 6,
  });

  const tcVal = props.metrics?.find((m) => m.label === "Test Cases")?.value;
  const bugsVal = props.metrics?.find((m) => m.label === "Bug Entries")?.value;
  const tasksVal = props.metrics?.find((m) => m.label === "Open Tasks")?.value;
  const runsVal = props.metrics?.find((m) => m.label === "Sessions" || m.label === "Test Runs")?.value;

  const kpis: KpiData = {
    testCases: {
      value: tcVal !== undefined ? tcVal : props.overview?.kpis.testCases.value ?? 0,
      change: props.overview?.kpis.testCases.change,
    },
    testRuns: {
      value: runsVal !== undefined ? runsVal : props.overview?.kpis.testRuns.value ?? 0,
      change: props.overview?.kpis.testRuns.change,
    },
    openBugs: {
      value: bugsVal !== undefined ? bugsVal : props.overview?.kpis.openBugs.value ?? 0,
      change: props.overview?.kpis.openBugs.change,
    },
    activeTasks: {
      value: tasksVal !== undefined ? tasksVal : props.overview?.kpis.activeTasks.value ?? 0,
      change: props.overview?.kpis.activeTasks.change,
    },
  };

  const rawTrend: ExecutionTrendPoint[] = props.overview?.executionTrend ?? [];
  const executionTrend: ExecutionTrendPoint[] =
    dateRangePreset === "7d" ? rawTrend.slice(-7) : rawTrend;

  const resultBreakdown: ResultBreakdownData = props.overview?.resultBreakdown ?? {
    total: kpis.testCases.value,
    passed: { count: 0, percent: 0 },
    failed: { count: 0, percent: 0 },
    blocked: { count: 0, percent: 0 },
    notRun: { count: 0, percent: 0 },
  };

  const bugBreakdown = props.overview?.bugBreakdown;
  const recentWorkLogs: OverviewWorkLogItem[] = props.overview?.recentWorkLogs ?? [];
  const recentBugs: OverviewBugItem[] = props.overview?.recentBugs ?? [];

  const todayTestRuns: OverviewTestRunItem[] = props.overview?.todayTestRuns ?? [];

  const projectOverview: OverviewProjectItem[] = props.overview?.projectOverview ?? [];

  const generateStandupText = () => {
    const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    const workLogLines = recentWorkLogs
      .slice(0, 3)
      .map((w) => `- [${w.project}] ${w.description} (${formatDuration(w.durationMinutes)})`)
      .join("\n");
    const bugSummary = bugBreakdown
      ? `${kpis.openBugs.value} open (${bugBreakdown.critical} critical, ${bugBreakdown.high} high, ${bugBreakdown.medium} medium, ${bugBreakdown.low} low)`
      : `${kpis.openBugs.value} open bugs`;
    return [
      `*Daily Report - ${date}*`,
      ``,
      `*Recent Work Logged:*`,
      workLogLines || `- No work logs recorded yet`,
      ``,
      `*QA & Defects Summary:*`,
      `- Open bugs: ${bugSummary}`,
      `- Test cases: ${kpis.testCases.value} | Test runs: ${kpis.testRuns.value} | Active tasks: ${kpis.activeTasks.value}`,
      ``,
      `*Blockers:*`,
      bugBreakdown && bugBreakdown.critical > 0
        ? `- ${bugBreakdown.critical} critical bug(s) require immediate attention`
        : `- None flagged`,
    ].join("\n");
  };

  return (
    <div className="space-y-6 pb-12">
      <Breadcrumb crumbs={[{ label: "Dashboard" }]} />

      {/* Top Header: Clean, uncluttered layout with quick 7D/30D filter and primary actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 dark:border-slate-800/80 pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Real-time quality health, test execution trends, and defect lifecycle
          </p>
        </div>

        {/* Action controls: View Toggle + 7D / 30D + Standup + New Run */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <DashboardViewToggle activeView="overview" />

          {/* Quick Date Range Pill: 7D vs 30D */}
          <div className="inline-flex items-center rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setDateRangePreset("7d")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                dateRangePreset === "7d"
                  ? "bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400 font-bold"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              7D
            </button>
            <button
              type="button"
              onClick={() => setDateRangePreset("30d")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                dateRangePreset === "30d"
                  ? "bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400 font-bold"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              30D
            </button>
          </div>

          {/* Standup Button */}
          <button
            type="button"
            onClick={() => setShowStandup(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Note size={14} weight="bold" />
            <span>Standup</span>
          </button>

          {/* "+ New Test Run" Button */}
          <div className="relative inline-flex rounded-xl shadow-2xs">
            <Link
              href="/test-execution"
              className="inline-flex h-9 items-center gap-1.5 rounded-l-xl bg-blue-600 px-3.5 text-xs font-bold text-white transition hover:bg-blue-700"
            >
              <Plus size={14} weight="bold" />
              <span>New Run</span>
            </Link>
            <button
              ref={newRunTriggerRef}
              type="button"
              onClick={toggleNewRunMenu}
              className="inline-flex h-9 items-center justify-center rounded-r-xl border-l border-blue-500 bg-blue-600 px-2 text-white transition hover:bg-blue-700 cursor-pointer"
              aria-label="Options"
            >
              <CaretDown size={12} weight="bold" />
            </button>

            {newRunReady &&
              createPortal(
                <div
                  ref={newRunMenuRef}
                  style={newRunPortalStyle}
                  className="w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                >
                  <Link
                    href="/test-execution"
                    onClick={closeNewRunMenu}
                    className="block rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Run Test Suite
                  </Link>
                  <Link
                    href="/test-plans"
                    onClick={closeNewRunMenu}
                    className="block rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Create Test Plan
                  </Link>
                  <Link
                    href="/test-cases"
                    onClick={closeNewRunMenu}
                    className="block rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Add Test Case
                  </Link>
                </div>,
                document.body,
              )}
          </div>
        </div>
      </div>

      {props.qualityHealthScore || props.resolutionRate ? (
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-4 flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Quality Health</h3>
            </div>
            {props.qualityHealthScore && (
              <div className="flex items-center justify-center py-1">
                <QualityHealthScore qualityHealthScore={props.qualityHealthScore} />
              </div>
            )}
            {props.resolutionRate && <ResolutionRateMetric resolutionRate={props.resolutionRate} />}
          </div>
          <div className="lg:col-span-8">
            <DashboardKpiCards kpis={kpis} columns={2} />
          </div>
        </section>
      ) : (
        <DashboardKpiCards kpis={kpis} columns={4} />
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <TestExecutionTrendChart data={executionTrend} />
        </div>
        <div className="lg:col-span-4">
          <TestCaseBreakdownChart data={resultBreakdown} bugBreakdown={bugBreakdown} />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <RecentActivityTableCard runs={todayTestRuns} bugs={recentBugs} workLogs={recentWorkLogs} />
        </div>
        <div className="lg:col-span-4">
          <TopProjectsCard projects={projectOverview} />
        </div>
      </section>

      <section>
        <TimesheetWidget />
      </section>

      <DashboardStandupModal
        open={showStandup}
        text={generateStandupText()}
        onClose={() => setShowStandup(false)}
        onCopy={() => {
          navigator.clipboard.writeText(generateStandupText());
          toast("Copied standup log!", "success");
          setShowStandup(false);
        }}
      />
    </div>
  );
}
