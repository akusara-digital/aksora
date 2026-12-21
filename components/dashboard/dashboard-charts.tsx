"use client";

import { useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { DotsThreeVertical } from "@phosphor-icons/react";
import { ResponsiveContainer } from "@/components/shared/responsive-container";
import { useTheme } from "@/hooks/use-theme";

const SafeAreaChart = (AreaChart || (({ children }: { children?: React.ReactNode }) => <div>{children}</div>)) as typeof AreaChart;
const SafeArea = (Area || (() => null)) as typeof Area;
const SafePieChart = (PieChart || (({ children }: { children?: React.ReactNode }) => <div>{children}</div>)) as typeof PieChart;
const SafePie = (Pie || (() => null)) as typeof Pie;
const SafeCell = (Cell || (() => null)) as typeof Cell;
const SafeXAxis = (XAxis || (() => null)) as typeof XAxis;
const SafeYAxis = (YAxis || (() => null)) as typeof YAxis;
const SafeTooltip = (Tooltip || (() => null)) as typeof Tooltip;
const SafeCartesianGrid = (CartesianGrid || (() => null)) as typeof CartesianGrid;

export type ExecutionTrendPoint = {
  date: string;
  passed: number;
  failed: number;
  blocked: number;
  notRun: number;
  loggedHours?: number;
  bugsReported?: number;
};

export type ResultBreakdownData = {
  total: number;
  passed: { count: number; percent: number };
  failed: { count: number; percent: number };
  blocked: { count: number; percent: number };
  notRun: { count: number; percent: number };
};

export type BugBreakdownData = {
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  resolved: number;
};

// 1. Left Card: Reports (Curved Area Chart)
export function TestExecutionTrendChart({ data }: { data: ExecutionTrendPoint[] }) {
  const hasTestExec = data.some((d) => d.passed > 0 || d.failed > 0 || d.blocked > 0);
  const hasWorkLogs = data.some((d) => (d.loggedHours ?? 0) > 0);
  const hasBugs = data.some((d) => (d.bugsReported ?? 0) > 0);
  const defaultMetric: "passed" | "total" | "loggedHours" | "bugsReported" = hasTestExec
    ? "passed"
    : hasWorkLogs
      ? "loggedHours"
      : hasBugs
        ? "bugsReported"
        : "passed";
  const [metricKey, setMetricKey] = useState<"passed" | "total" | "loggedHours" | "bugsReported">(defaultMetric);
  const { theme } = useTheme();
  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const gridStroke = isDark ? "#1e293b" : "#f1f5f9";
  const axisColor = isDark ? "#94a3b8" : "#64748b";

  // Format data with synthetic total if needed
  const chartData = data.map((d) => ({
    ...d,
    total: d.passed + d.failed + d.blocked + d.notRun || d.passed,
    loggedHours: d.loggedHours ?? 0,
    bugsReported: d.bugsReported ?? 0,
  }));

  const subtitleMap = {
    passed: "Passed test executions over time",
    total: "Total test runs & sessions over time",
    loggedHours: "Daily work hours logged across projects",
    bugsReported: "Defects reported per day",
  };

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 transition-colors">
      {/* Header matching Group 659 Reports card */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Reports</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitleMap[metricKey]}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setMetricKey("loggedHours")}
              className={`cursor-pointer rounded-md px-2.5 py-1 transition ${metricKey === "loggedHours" ? "bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400 font-bold" : "hover:text-slate-950"}`}
            >
              Work Hours
            </button>
            <button
              type="button"
              onClick={() => setMetricKey("bugsReported")}
              className={`cursor-pointer rounded-md px-2.5 py-1 transition ${metricKey === "bugsReported" ? "bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400 font-bold" : "hover:text-slate-950"}`}
            >
              Bugs
            </button>
            <button
              type="button"
              onClick={() => setMetricKey("passed")}
              className={`cursor-pointer rounded-md px-2.5 py-1 transition ${metricKey === "passed" ? "bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400 font-bold" : "hover:text-slate-950"}`}
            >
              Passed
            </button>
            <button
              type="button"
              onClick={() => setMetricKey("total")}
              className={`cursor-pointer rounded-md px-2.5 py-1 transition ${metricKey === "total" ? "bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400 font-bold" : "hover:text-slate-950"}`}
            >
              Total Runs
            </button>
          </div>
        </div>
      </div>

      {/* Curved Area Chart with Purple/Pink-to-Blue Gradient Line & Shading */}
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <SafeAreaChart data={chartData} margin={{ top: 15, right: 10, left: -20, bottom: 0 }}>
            <defs>
              {/* Gradient stroke from blue to purple-pink matching Group 659 */}
              <linearGradient id="reportsStroke" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#3b82f6" />
                <stop offset="60%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#ec4899" />
              </linearGradient>
              {/* Shaded gradient area underneath */}
              <linearGradient id="reportsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.35} />
                <stop offset="70%" stopColor="#3b82f6" stopOpacity={0.08} />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <SafeCartesianGrid stroke={gridStroke} vertical={false} strokeDasharray="3 3" />
            <SafeXAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: axisColor, fontWeight: 500 }}
              axisLine={false}
              tickLine={false}
              dy={8}
            />
            <SafeYAxis
              tick={{ fontSize: 11, fill: axisColor, fontWeight: 500 }}
              axisLine={false}
              tickLine={false}
              dx={-4}
            />
            <SafeTooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const item = payload[0].payload as ExecutionTrendPoint & { total: number };
                  return (
                    <div
                      className={`rounded-xl border px-3.5 py-2 text-xs shadow-xl ${
                        isDark
                          ? "border-slate-800 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-900 shadow-md"
                      }`}
                    >
                      <p className={`font-semibold ${isDark ? "text-slate-300" : "text-slate-500"}`}>{item.date}</p>
                      <p className={`mt-1 font-bold ${isDark ? "text-[#a3e635]" : "text-emerald-600"}`}>
                        {metricKey === "loggedHours"
                          ? `Logged: ${item.loggedHours ?? 0}h`
                          : metricKey === "bugsReported"
                            ? `Bugs: ${item.bugsReported ?? 0}`
                            : metricKey === "passed"
                              ? `Passed: ${item.passed}`
                              : `Total: ${item.total}`}
                      </p>
                      {item.failed > 0 && <p className="text-[10px] text-rose-500 font-semibold">Failed: {item.failed}</p>}
                    </div>
                  );
                }
                return null;
              }}
            />
            <SafeArea
              type="monotone"
              dataKey={metricKey}
              stroke="url(#reportsStroke)"
              strokeWidth={3}
              fill="url(#reportsFill)"
              activeDot={{ r: 6, fill: "#ffffff", stroke: "#8b5cf6", strokeWidth: 3 }}
            />
          </SafeAreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// 2. Right Card: Analytics (Donut Chart — auto-switches to Bug Severity when Test Cases = 0)
export function TestCaseBreakdownChart({
  data,
  bugBreakdown,
}: {
  data: ResultBreakdownData;
  bugBreakdown?: BugBreakdownData;
}) {
  const testSum = data.passed.count + data.notRun.count + (data.failed.count + data.blocked.count);
  const bugSum = bugBreakdown?.total ?? 0;
  const [mode, setMode] = useState<"tests" | "bugs">(testSum === 0 && bugSum > 0 ? "bugs" : "tests");

  const passRate = testSum > 0 ? Math.round((data.passed.count / testSum) * 100) : 0;
  const { theme } = useTheme();
  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const testPieData = [
    { name: "Passed", value: data.passed.count || 0, color: "#10b981" },
    { name: "In Progress", value: data.notRun.count || 0, color: "#f59e0b" },
    { name: "Failed", value: (data.failed.count + data.blocked.count) || 0, color: "#ef4444" },
  ];

  const bugPieData = [
    { name: "Critical", value: bugBreakdown?.critical ?? 0, color: "#ef4444" },
    { name: "High", value: bugBreakdown?.high ?? 0, color: "#f97316" },
    { name: "Medium", value: bugBreakdown?.medium ?? 0, color: "#f59e0b" },
    { name: "Low", value: bugBreakdown?.low ?? 0, color: "#3b82f6" },
  ];

  const isBugMode = mode === "bugs";
  const pieData = isBugMode ? bugPieData : testPieData;
  const sum = isBugMode ? bugSum : testSum;

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 transition-colors">
      {/* Header */}
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {isBugMode ? "Bug Severity Breakdown" : "Test Verdict Distribution"}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isBugMode ? "Open defects by severity level" : "Execution outcomes across test suites"}
          </p>
        </div>
        <div className="flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300">
          <button
            type="button"
            onClick={() => setMode("bugs")}
            className={`cursor-pointer rounded-md px-2 py-0.5 transition ${isBugMode ? "bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400 font-bold" : "hover:text-slate-950"}`}
          >
            Bugs
          </button>
          <button
            type="button"
            onClick={() => setMode("tests")}
            className={`cursor-pointer rounded-md px-2 py-0.5 transition ${!isBugMode ? "bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400 font-bold" : "hover:text-slate-950"}`}
          >
            Tests
          </button>
        </div>
      </div>

      {/* Donut Chart with centered KPI */}
      <div className="relative flex h-52 items-center justify-center">
        <ResponsiveContainer width="100%" height="100%">
          <SafePieChart>
            <SafeTooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const item = payload[0];
                  return (
                    <div
                      className={`rounded-xl border px-3.5 py-2 text-xs shadow-xl ${
                        isDark
                          ? "border-slate-800 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-900 shadow-md"
                      }`}
                    >
                      <p className={`font-semibold ${isDark ? "text-slate-300" : "text-slate-500"}`}>{item.name}</p>
                      <p className="mt-0.5 font-bold tabular-nums">
                        {item.value} {isBugMode ? "bugs" : "cases"} ({sum > 0 ? Math.round((Number(item.value) / sum) * 100) : 0}%)
                      </p>
                    </div>
                  );
                }
                return null;
              }}
            />
            <SafePie
              data={pieData}
              innerRadius={65}
              outerRadius={85}
              paddingAngle={3}
              dataKey="value"
            >
              {pieData.map((entry) => (
                <SafeCell key={entry.name} fill={entry.color} />
              ))}
            </SafePie>
          </SafePieChart>
        </ResponsiveContainer>

        <div className="pointer-events-none absolute flex flex-col items-center justify-center text-center">
          <span className="text-3xl font-black text-slate-900 dark:text-white leading-none tabular-nums">
            {isBugMode ? bugSum : `${passRate}%`}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-1">
            {isBugMode ? "Open Bugs" : "Pass Rate"}
          </span>
        </div>
      </div>

      {/* Legend with matching colors */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-slate-100 dark:border-slate-800/80 pt-4 text-xs font-semibold">
        {pieData.map((entry) => (
          <div key={entry.name} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
            <span className="text-slate-700 dark:text-slate-200">
              {entry.name} ({entry.value})
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
