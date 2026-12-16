"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Kanban,
  Bug,
  MagnifyingGlass,
  Plus,
  CheckCircle,
  X,
  DownloadSimple,
  CaretUp,
  CaretDown,
} from "@phosphor-icons/react";
import { ModulePagination } from "@/components/module/module-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { readUrlPage, readUrlParam, useSyncUrlParams } from "@/hooks/use-url-query-sync";
import { downloadCsvFile } from "@/lib/csv-export";
import { PAGE_SIZE } from "@/lib/pagination";
import { cn } from "@/lib/utils";
import type { MyWorkItem } from "@/lib/my-work";

interface MyWorkViewProps {
  items: MyWorkItem[];
  todayMinutes: number;
  userName: string;
}

function getPriorityBadge(priority: string) {
  const p = priority.toLowerCase();
  if (p.includes("urgent") || p.includes("critical") || p.includes("high") || p.includes("blocker") || p === "p0" || p === "p1") {
    return "text-rose-700";
  }
  if (p.includes("medium") || p.includes("normal") || p === "p2") {
    return "text-amber-700";
  }
  return "text-blue-700";
}

function getStatusBadge(status: string) {
  const s = status.toLowerCase();
  if (s.includes("done") || s.includes("resolved") || s.includes("closed")) {
    return "text-emerald-700";
  }
  if (s.includes("progress") || s.includes("review") || s.includes("test") || s.includes("doing")) {
    return "text-blue-700";
  }
  if (s.includes("block") || s.includes("reject") || s.includes("cancel") || s.includes("open")) {
    return "text-rose-600";
  }
  return "text-gray-700";
}

export function MyWorkView({ items, todayMinutes, userName: _userName }: MyWorkViewProps) {
  const [activeTab, setActiveTab] = useState<"all" | "tasks" | "bugs">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<"project" | "title" | "type" | "priority" | "status" | "workspace" | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const hydratedRef = useRef(false);

  useEffect(() => {
    const urlTab = readUrlParam("tab", "all");
    if (urlTab === "tasks" || urlTab === "bugs") setActiveTab(urlTab);
    const urlQ = readUrlParam("q", "");
    if (urlQ) setSearchQuery(urlQ);
    setPage(readUrlPage());
    hydratedRef.current = true;
  }, []);

  const taskCount = items.filter((item) => item.type === "Task").length;
  const bugCount = items.filter((item) => item.type === "Bug").length;
  const totalCount = items.length;

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (activeTab === "tasks" && item.type !== "Task") return false;
      if (activeTab === "bugs" && item.type !== "Bug") return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        item.title.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.project.toLowerCase().includes(q) ||
        item.workspace.toLowerCase().includes(q)
      );
    });
  }, [items, activeTab, searchQuery]);

  const sortedItems = useMemo(() => {
    if (!sortBy) return filteredItems;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filteredItems].sort((a, b) => String(a[sortBy] || "").localeCompare(String(b[sortBy] || "")) * dir);
  }, [filteredItems, sortBy, sortDir]);

  const handleSort = (col: "project" | "title" | "type" | "priority" | "status" | "workspace") => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
    setPage(1);
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `my-work-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Code", "Type", "Project", "Title", "Priority", "Status", "Workspace"],
      sortedItems.map((i) => [i.code, i.type, i.project, i.title, i.priority, i.status, i.workspace]),
    );
  };

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = sortedItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    if (!hydratedRef.current) return;
    setPage(1);
  }, [activeTab, searchQuery]);

  useSyncUrlParams(
    { tab: activeTab, q: searchQuery.trim(), page: safePage },
    { tab: "all", q: "", page: 1 },
  );

  const targetMinutes = 480;
  const targetPct = Math.min(100, Math.round((todayMinutes / targetMinutes) * 100));

  return (
    <div className="space-y-4">
      {/* Today's Work Log Summary */}
      <section
        aria-label="Today's Work Log"
        className="border border-gray-200 bg-white p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Today&apos;s Work Log
              </h2>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold tracking-tight text-gray-900">
                {(todayMinutes / 60).toFixed(1)} hrs logged today
              </span>
              <span className="text-xs font-medium text-gray-500">
                ({todayMinutes} mins)
              </span>
            </div>
          </div>

          <Link
            href="/work-logs"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-blue-600 px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
          >
            <Plus size={14} weight="bold" />
            <span>Log Daily Work</span>
          </Link>
        </div>

        <div className="mt-3 border-t border-gray-100 pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-gray-500">
              Daily target progress: <strong className="text-gray-800">{targetPct}%</strong> of 8.0 hrs
            </span>
            <span className="text-gray-400">
              {todayMinutes >= targetMinutes ? "Target achieved!" : `${Math.max(0, 8 - todayMinutes / 60).toFixed(1)} hrs remaining`}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                targetPct >= 100 ? "bg-emerald-500" : targetPct >= 50 ? "bg-blue-600" : "bg-amber-500",
              )}
              style={{ width: `${targetPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Main Uniform Table Card */}
      <section className="overflow-hidden border border-gray-200 bg-white">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-2.5 sm:px-5">
          <div
            role="tablist"
            aria-label="Filter work items"
            className="flex h-8 items-center overflow-hidden border border-gray-200 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "all"}
              onClick={() => setActiveTab("all")}
              className={cn(
                "h-full px-3 text-xs font-medium transition-colors cursor-pointer",
                activeTab === "all" ? "bg-gray-100 font-semibold text-gray-900" : "text-gray-500 hover:bg-gray-50",
              )}
            >
              All ({totalCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "tasks"}
              onClick={() => setActiveTab("tasks")}
              className={cn(
                "h-full border-l border-gray-200 px-3 text-xs font-medium transition-colors cursor-pointer",
                activeTab === "tasks" ? "bg-gray-100 font-semibold text-blue-700" : "text-gray-500 hover:bg-gray-50",
              )}
            >
              Tasks ({taskCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "bugs"}
              onClick={() => setActiveTab("bugs")}
              className={cn(
                "h-full border-l border-gray-200 px-3 text-xs font-medium transition-colors cursor-pointer",
                activeTab === "bugs" ? "bg-gray-100 font-semibold text-rose-700" : "text-gray-500 hover:bg-gray-50",
              )}
            >
              Bugs ({bugCount})
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <MagnifyingGlass
                size={14}
                weight="bold"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title, code, or project..."
                className="h-8 w-full border border-gray-200 bg-white pl-8 pr-7 text-xs font-medium text-gray-900 placeholder:text-gray-400 outline-none focus:border-blue-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X size={12} weight="bold" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={sortedItems.length === 0}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
              title="Export filtered work items to CSV"
            >
              <DownloadSimple size={13} weight="bold" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
          </div>
        </div>

        {/* Table Content */}
        {filteredItems.length === 0 ? (
          <EmptyState
            className="border-0"
            icon={<CheckCircle size={24} weight="bold" />}
            title={items.length === 0 ? "All caught up!" : "No matching work items found"}
            description={
              items.length === 0
                ? "There is no open task or bug assigned to you across your active workspaces."
                : `No work items matched "${searchQuery}". Try adjusting your search query or reset the filter.`
            }
            action={
              searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="inline-flex h-8 items-center rounded-md border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Clear Search
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm text-gray-700">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/70 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  <th className="w-12 px-4 py-3 text-center">No.</th>
                  {(
                    [
                      ["project", "Project"],
                      ["title", "Title"],
                      ["type", "Type"],
                      ["priority", "Priority"],
                      ["status", "Status"],
                      ["workspace", "Workspace"],
                    ] as const
                  ).map(([key, label]) => (
                    <th key={key} className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort(key)}
                        className="inline-flex items-center gap-1 uppercase hover:text-gray-800 cursor-pointer"
                      >
                        <span>{label}</span>
                        {sortBy === key && (sortDir === "asc" ? <CaretUp size={11} weight="bold" /> : <CaretDown size={11} weight="bold" />)}
                      </button>
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paginatedItems.map((item, idx) => (
                  <tr key={`${item.type}-${item.id}`} className="transition-colors hover:bg-gray-50/60">
                    <td className="px-4 py-3 text-center text-xs font-medium text-gray-500 align-top">
                      {(safePage - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    <td className="px-4 py-3 font-semibold text-blue-700 whitespace-nowrap align-top">
                      {item.project}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <Link
                        href={item.href}
                        className="font-medium text-gray-900 hover:text-blue-600 transition break-words"
                      >
                        {item.title}
                      </Link>
                      <span className="ml-2 font-mono text-[11px] text-gray-400">{item.code}</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap align-top">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold",
                          item.type === "Bug"
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-blue-200 bg-blue-50 text-blue-700",
                        )}
                      >
                        {item.type === "Bug" ? (
                          <Bug size={11} weight="bold" />
                        ) : (
                          <Kanban size={11} weight="bold" />
                        )}
                        {item.type}
                      </span>
                    </td>
                    <td className={cn("px-4 py-3 text-xs font-bold uppercase whitespace-nowrap align-top", getPriorityBadge(item.priority))}>
                      {item.priority}
                    </td>
                    <td className={cn("px-4 py-3 text-xs font-bold uppercase whitespace-nowrap align-top", getStatusBadge(item.status))}>
                      {item.status}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap align-top">
                      {item.workspace}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap align-top">
                      <Link
                        href={item.href}
                        className="inline-flex h-7 items-center rounded border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-4 pb-4">
          <ModulePagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filteredItems.length}
            pageSize={PAGE_SIZE}
            onPrev={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
            onGoToPage={(p) => setPage(p)}
          />
        </div>
      </section>
    </div>
  );
}
