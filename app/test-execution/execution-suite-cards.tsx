"use client";

import Link from "next/link";
import { CustomSelect } from "@/components/ui/custom-select";
import {
  Play,
  Lightning,
  Checks,
  ChartLineUp,
  X,
  Funnel,
  Table as TableIcon,
  Kanban as KanbanIcon,
  SquaresFour,
  DownloadSimple,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useMemo } from "react";
import { toast } from "@/components/ui/toast";
import { InProgressCard, ReadyCard } from "./execution-run-card-items";
import { ExecutionSuiteTable, type ExecutionSuiteSortKey } from "./execution-suite-table";
import { ExecutionSuiteKanban } from "./execution-suite-kanban";
import { ModulePagination } from "@/components/module/module-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { readUrlPage, readUrlParam, useSyncUrlParams } from "@/hooks/use-url-query-sync";
import { downloadCsvFile } from "@/lib/csv-export";
import { PAGE_SIZE } from "@/lib/pagination";
import { UI_FLAGS } from "@/lib/ui-feature-flags";

export type SuiteWithRun = {
  id: number;
  title: string;
  status: string;
  assignee: string;
  notes: string;
  publicToken: string;
  testPlanId: string;
  caseCount: number;
  project: string;
  planName: string;
  lastRun: {
    id: number;
    runNumber: number;
    status: string;
    tester: string;
    passed: number;
    failed: number;
    blocked: number;
    totalCases: number;
    startedAt: string;
    completedAt: string | null;
  } | null;
};

export interface ExecutionSuiteCardsProps {
  suites?: SuiteWithRun[];
  projects?: string[];
  plans?: Array<{ id: number; title: string; project?: string }>;
  metrics?: {
    activeRuns: number;
    readySuites: number;
    completedRuns: number;
    totalCases: number;
    passRate: number | null;
  };
  initialSearch?: string;
  inProgress?: SuiteWithRun[];
  ready?: SuiteWithRun[];
}

export function ExecutionSuiteCards({
  suites: rawSuites,
  projects = [],
  plans = [],
  metrics,
  initialSearch = "",
  inProgress: legacyInProgress,
  ready: legacyReady,
}: ExecutionSuiteCardsProps) {
  const router = useRouter();
  const [creating, setCreating] = useState<number | null>(null);
  const [search, setSearch] = useState(initialSearch);
  const [selectedProject, setSelectedProject] = useState<string>("all");
  const [selectedPlan, setSelectedPlan] = useState<string>("all");
  const [statusTab, setStatusTab] = useState<"all" | "in-progress" | "ready" | "completed">("all");
  const [viewMode, setViewMode] = useState<"table" | "kanban" | "cards">("table");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<ExecutionSuiteSortKey | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const hydratedRef = useRef(false);

  useEffect(() => {
    const urlProject = readUrlParam("project", "all");
    if (urlProject !== "all") setSelectedProject(urlProject);
    const urlPlan = readUrlParam("plan", "all");
    if (urlPlan !== "all") setSelectedPlan(urlPlan);
    const urlStatus = readUrlParam("status", "all");
    if (urlStatus === "in-progress" || urlStatus === "ready" || urlStatus === "completed") {
      setStatusTab(urlStatus);
    }
    const urlView = readUrlParam("view", "");
    if (urlView === "table" || urlView === "kanban" || urlView === "cards") {
      setViewMode(urlView);
    } else {
      try {
        const saved = window.localStorage.getItem("aksora-view-test-runs");
        if (saved === "table" || saved === "kanban" || saved === "cards") setViewMode(saved);
      } catch {
        // ignore storage errors
      }
    }
    setPage(readUrlPage());
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      window.localStorage.setItem("aksora-view-test-runs", viewMode);
    } catch {
      // ignore storage errors
    }
  }, [viewMode]);

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  const allSuites = useMemo(() => {
    if (rawSuites && rawSuites.length > 0) return rawSuites;
    const combined: SuiteWithRun[] = [];
    if (legacyInProgress) combined.push(...legacyInProgress);
    if (legacyReady) combined.push(...legacyReady);
    return combined;
  }, [rawSuites, legacyInProgress, legacyReady]);

  const startNewRun = async (suite: SuiteWithRun) => {
    if (creating) return;
    setCreating(suite.id);
    try {
      const res = await fetch("/api/execution-runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testSuiteId: suite.id, testPlanId: suite.testPlanId }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Failed to create run");
      }
      const { data } = await res.json();
      router.push(`/test-execution/${suite.publicToken}/run/${data.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to start run", "error");
    } finally {
      setCreating(null);
    }
  };

  const planOptions = useMemo(() => {
    if (plans && plans.length > 0) {
      if (selectedProject !== "all") {
        return plans.filter((p) => !p.project || p.project === selectedProject);
      }
      return plans;
    }
    const map = new Map<string, { id: number; title: string }>();
    allSuites.forEach((s) => {
      if (s.testPlanId && s.planName && s.planName !== "Standalone") {
        map.set(s.testPlanId, { id: Number(s.testPlanId) || 0, title: s.planName });
      }
    });
    return Array.from(map.values());
  }, [plans, allSuites, selectedProject]);

  const baseFilteredSuites = useMemo(() => {
    return allSuites.filter((suite) => {
      if (selectedProject !== "all" && suite.project !== selectedProject) return false;
      if (selectedPlan !== "all") {
        if (suite.testPlanId !== selectedPlan && suite.planName !== selectedPlan) {
          return false;
        }
      }
      if (search.trim()) {
        const term = search.toLowerCase();
        const matches = [
          suite.title,
          suite.project,
          suite.planName,
          suite.assignee,
          suite.lastRun?.tester || "",
        ].some((v) => v.toLowerCase().includes(term));
        if (!matches) return false;
      }
      return true;
    });
  }, [allSuites, selectedProject, selectedPlan, search]);

  const filteredSuites = useMemo(() => {
    return baseFilteredSuites.filter((suite) => {
      if (statusTab === "in-progress") return suite.lastRun?.status === "in-progress";
      if (statusTab === "ready") return !suite.lastRun || suite.lastRun.status !== "in-progress";
      if (statusTab === "completed") return suite.lastRun?.status === "completed";
      return true;
    });
  }, [baseFilteredSuites, statusTab]);

  const sortedSuites = useMemo(() => {
    if (!sortBy) return filteredSuites;
    const dir = sortDir === "asc" ? 1 : -1;
    const getPassRate = (s: SuiteWithRun) => {
      const total = s.lastRun?.totalCases || s.caseCount || 0;
      return total > 0 ? Math.round(((s.lastRun?.passed || 0) / total) * 100) : -1;
    };
    return [...filteredSuites].sort((a, b) => {
      if (sortBy === "caseCount") return (a.caseCount - b.caseCount) * dir;
      if (sortBy === "passRate") return (getPassRate(a) - getPassRate(b)) * dir;
      if (sortBy === "status") return String(a.lastRun?.status || "ready").localeCompare(String(b.lastRun?.status || "ready")) * dir;
      if (sortBy === "assignee") return String(a.lastRun?.tester || a.assignee || "").localeCompare(String(b.lastRun?.tester || b.assignee || "")) * dir;
      return String(a[sortBy] || "").localeCompare(String(b[sortBy] || "")) * dir;
    });
  }, [filteredSuites, sortBy, sortDir]);

  const handleSort = (key: ExecutionSuiteSortKey) => {
    if (sortBy === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(key);
      setSortDir("asc");
    }
    setPage(1);
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `test-runs-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Suite", "Project", "Test Plan", "Cases", "Latest Run Status", "Pass Rate (%)", "Assignee / Tester"],
      sortedSuites.map((s) => {
        const total = s.lastRun?.totalCases || s.caseCount || 0;
        const passRate = total > 0 ? Math.round(((s.lastRun?.passed || 0) / total) * 100) : "";
        return [
          s.title,
          s.project,
          s.planName,
          s.caseCount,
          s.lastRun?.status || "ready",
          passRate,
          s.lastRun?.tester || s.assignee || "Unassigned",
        ];
      }),
    );
  };

  const totalPages = Math.max(1, Math.ceil(sortedSuites.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedSuites = useMemo(
    () => sortedSuites.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [sortedSuites, safePage],
  );

  useEffect(() => {
    if (!hydratedRef.current) return;
    setPage(1);
  }, [selectedProject, selectedPlan, statusTab, search, viewMode]);

  useSyncUrlParams(
    {
      project: selectedProject,
      plan: selectedPlan,
      status: statusTab,
      view: viewMode,
      page: safePage,
    },
    { project: "all", plan: "all", status: "all", view: "table", page: 1 },
  );

  const inProgressList = useMemo(
    () => paginatedSuites.filter((s) => s.lastRun?.status === "in-progress"),
    [paginatedSuites],
  );
  const readyList = useMemo(
    () => paginatedSuites.filter((s) => !s.lastRun || s.lastRun.status !== "in-progress"),
    [paginatedSuites],
  );

  const counts = useMemo(() => {
    return {
      all: baseFilteredSuites.length,
      inProgress: baseFilteredSuites.filter((s) => s.lastRun?.status === "in-progress").length,
      ready: baseFilteredSuites.filter((s) => !s.lastRun || s.lastRun.status !== "in-progress").length,
      completed: baseFilteredSuites.filter((s) => s.lastRun?.status === "completed").length,
    };
  }, [baseFilteredSuites]);

  if (allSuites.length === 0) {
    return (
      <EmptyState
        icon={<Play size={24} weight="bold" />}
        title="No active test suites"
        description="Create a test suite in Test Cases and set its status to Active or Draft to begin executing test runs."
        action={
          <Link
            href="/test-cases"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-4 text-xs font-bold text-white transition hover:bg-blue-700 shadow-xs"
          >
            Manage Test Cases
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 0. Execution Scopes Indicator Banner */}
      {UI_FLAGS.TEST_RUNS_KPI_HEADER && (
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold uppercase tracking-wider text-[10px] text-blue-700 bg-blue-100/90 px-2 py-0.5 rounded-md">
            Flexible Test Runs
          </span>
          <span className="text-slate-600">Run tests flexibly at 3 levels:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-medium text-slate-700">
          <span className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200/80 shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-blue-600" />
            <strong className="font-bold text-slate-900">By Test Plan</strong> (Sprint / Release)
          </span>
          <span className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200/80 shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            <strong className="font-bold text-slate-900">By Test Suite</strong> (Module / Feature)
          </span>
          <span className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200/80 shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-slate-600" />
            <strong className="font-bold text-slate-900">By Test Case</strong> (Single Retest)
          </span>
        </div>
      </div>
      )}

      {/* 1. KPI Metric Overview Cards */}
      {UI_FLAGS.TEST_RUNS_KPI_HEADER && metrics && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Active Runs</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Lightning size={15} weight="fill" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900">{metrics.activeRuns}</span>
              {metrics.activeRuns > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Live
                </span>
              ) : (
                <span className="text-xs text-slate-400">idle</span>
              )}
            </div>
            <p className="mt-1 text-[11px] font-medium text-slate-500">Currently executing suites</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Ready Suites</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Play size={15} weight="bold" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">{metrics.readySuites}</div>
            <p className="mt-1 text-[11px] font-medium text-slate-500">Awaiting new execution</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Total Cases</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Checks size={15} weight="bold" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">{metrics.totalCases}</div>
            <p className="mt-1 text-[11px] font-medium text-slate-500">Mapped in test library</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Pass Rate</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <ChartLineUp size={15} weight="bold" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={cn(
                  "text-2xl font-black",
                  metrics.passRate !== null && metrics.passRate >= 80
                    ? "text-emerald-600"
                    : metrics.passRate !== null && metrics.passRate >= 50
                    ? "text-amber-600"
                    : metrics.passRate !== null
                    ? "text-rose-600"
                    : "text-slate-400",
                )}
              >
                {metrics.passRate !== null ? `${metrics.passRate}%` : "-"}
              </span>
              <span className="text-xs text-slate-400">avg</span>
            </div>
            <p className="mt-1 text-[11px] font-medium text-slate-500">From latest run outcomes</p>
          </div>
        </div>
      )}

      {/* 2. Control & Filtering Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4">
        {/* Status Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStatusTab("all")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition",
              statusTab === "all"
                ? "bg-slate-900 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            All <span className="opacity-75">({counts.all})</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusTab("in-progress")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition",
              statusTab === "in-progress"
                ? "bg-blue-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-blue-700 hover:bg-blue-50/50",
            )}
          >
            <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
            In Progress <span className="opacity-75">({counts.inProgress})</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusTab("ready")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition",
              statusTab === "ready"
                ? "bg-slate-900 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            Ready <span className="opacity-75">({counts.ready})</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusTab("completed")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition",
              statusTab === "completed"
                ? "bg-slate-900 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            Completed <span className="opacity-75">({counts.completed})</span>
          </button>
          {/* View Mode Toggle: Table | Kanban | Cards (Matching Test Cases) */}
          <div className="flex h-8 items-center rounded-md border border-gray-200 bg-gray-50/80 p-0.5 ml-1">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={cn(
                "flex h-7 items-center gap-1 rounded px-2.5 text-xs font-semibold transition cursor-pointer",
                viewMode === "table"
                  ? "bg-white text-gray-900 shadow-2xs font-bold"
                  : "text-gray-500 hover:text-gray-900",
              )}
              title="Table View"
            >
              <TableIcon size={13} weight="bold" />
              <span className="hidden sm:inline">Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={cn(
                "flex h-7 items-center gap-1 rounded px-2.5 text-xs font-semibold transition cursor-pointer",
                viewMode === "kanban"
                  ? "bg-white text-gray-900 shadow-2xs font-bold"
                  : "text-gray-500 hover:text-gray-900",
              )}
              title="Kanban Board"
            >
              <KanbanIcon size={13} weight="bold" />
              <span className="hidden sm:inline">Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={cn(
                "flex h-7 items-center gap-1 rounded px-2.5 text-xs font-semibold transition cursor-pointer",
                viewMode === "cards"
                  ? "bg-white text-gray-900 shadow-2xs font-bold"
                  : "text-gray-500 hover:text-gray-900",
              )}
              title="Cards Grid"
            >
              <SquaresFour size={13} weight="bold" />
              <span className="hidden sm:inline">Cards</span>
            </button>
          </div>
        </div>

        {/* Project Selector & Search */}
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 mr-0.5">
            <Funnel size={13} weight="bold" />
            Filters
          </span>

          {projects.length > 0 && (
            <CustomSelect
              aria-label="Filter by project"
              value={selectedProject}
              onChange={(nextProject) => {
                setSelectedProject(nextProject);
                setSelectedPlan("all");
              }}
              options={[{ value: "all", label: "All Projects" }, ...projects.map((p) => ({ value: p, label: p }))]}
              className={cn("h-8 w-auto min-w-[130px] rounded-md px-2.5 py-1 text-xs font-semibold", selectedProject !== "all" ? "border-blue-300 bg-blue-50 text-blue-700 font-bold" : "border-gray-200 bg-white text-gray-700")}
            />
          )}

          {planOptions.length > 0 && (
            <CustomSelect
              aria-label="Filter by test plan"
              value={selectedPlan}
              onChange={setSelectedPlan}
              options={[{ value: "all", label: "All Plans" }, ...planOptions.map((p) => ({ value: String(p.id || p.title), label: p.title }))]}
              className={cn(
                "h-8 w-auto min-w-[130px] max-w-[180px] rounded-md px-2.5 py-1 text-xs font-semibold",
                selectedPlan !== "all"
                  ? "border-blue-300 bg-blue-50 text-blue-700 font-bold"
                  : "border-gray-200 bg-white text-gray-700",
              )}
            />
          )}

          {(selectedProject !== "all" || selectedPlan !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSelectedProject("all");
                setSelectedPlan("all");
              }}
              className="inline-flex h-8 items-center gap-1 rounded-md bg-gray-100 px-2.5 text-xs font-bold text-gray-600 transition hover:bg-gray-200 cursor-pointer"
            >
              <X size={11} weight="bold" />
              Clear
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={sortedSuites.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
            title="Export filtered test runs to CSV"
          >
            <DownloadSimple size={13} weight="bold" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        </div>
      </div>

      {/* 3. Filter Result Empty State */}
      {filteredSuites.length === 0 ? (
        <EmptyState
          icon={<Funnel size={24} weight="bold" />}
          title="No test suites match your filters"
          description="Try adjusting the project, status tab, or search query."
          action={
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setSelectedProject("all");
                setSelectedPlan("all");
                setStatusTab("all");
                if (typeof window !== "undefined") {
                  const params = new URLSearchParams(window.location.search);
                  if (params.has("q")) {
                    params.delete("q");
                    const qs = params.toString();
                    router.replace(qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
                  }
                }
              }}
              className="inline-flex h-8 items-center rounded-md border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Reset Filters
            </button>
          }
        />
      ) : viewMode === "table" ? (
        <>
          <ExecutionSuiteTable
            suites={paginatedSuites}
            creating={creating}
            onStartRun={startNewRun}
            pageOffset={(safePage - 1) * PAGE_SIZE}
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={handleSort}
          />
          <ModulePagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filteredSuites.length}
            pageSize={PAGE_SIZE}
            onPrev={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
            onGoToPage={(p) => setPage(p)}
          />
        </>
      ) : viewMode === "kanban" ? (
        <ExecutionSuiteKanban
          suites={filteredSuites}
          creating={creating}
          onStartRun={startNewRun}
        />
      ) : (
        <>
          {/* 4. In Progress Section */}
          {inProgressList.length > 0 && statusTab !== "ready" && statusTab !== "completed" && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  In Progress ({inProgressList.length})
                </h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {inProgressList.map((suite) => (
                  <InProgressCard key={suite.id} suite={suite} />
                ))}
              </div>
            </section>
          )}

          {/* 5. Ready to Execute Section */}
          {readyList.length > 0 && statusTab !== "in-progress" && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {statusTab === "completed" ? `Completed Runs (${readyList.length})` : `Ready to Run (${readyList.length})`}
                </h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {readyList.map((suite) => (
                  <ReadyCard
                    key={suite.id}
                    suite={suite}
                    onStartRun={startNewRun}
                    creating={creating === suite.id}
                  />
                ))}
              </div>
            </section>
          )}
          <ModulePagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filteredSuites.length}
            pageSize={PAGE_SIZE}
            onPrev={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
            onGoToPage={(p) => setPage(p)}
          />
        </>
      )}
    </div>
  );
}
