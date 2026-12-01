"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import { Funnel, X, Table, Kanban } from "@phosphor-icons/react";

export interface TestCaseFiltersProps {
  projectOptions: string[];
  filterProject: string;
  setFilterProject: (val: string) => void;
  filterStatus: string;
  setFilterStatus: (val: string) => void;
  suitesCount: number;
  onOpenNewSuiteModal?: () => void;
  onOpenNewCaseModal?: () => void;
  viewMode?: "table" | "kanban";
  onSetViewMode?: (mode: "table" | "kanban") => void;
  allConstant: string;
}

export function TestCaseFilters({
  projectOptions,
  filterProject,
  setFilterProject,
  filterStatus,
  setFilterStatus,
  suitesCount,
  onOpenNewSuiteModal: _onOpenNewSuiteModal,
  onOpenNewCaseModal: _onOpenNewCaseModal,
  viewMode = "table",
  onSetViewMode,
  allConstant,
}: TestCaseFiltersProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200/60 pb-3">
      {/* Left: View Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2.5">
        {onSetViewMode && (
          <div className="flex h-8 items-center border border-gray-200 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => onSetViewMode("table")}
              className={cn(
                "h-full px-3 text-[12px] font-medium transition-colors cursor-pointer",
                viewMode === "table"
                  ? "bg-gray-100 text-gray-900 font-semibold"
                  : "text-gray-500 hover:bg-gray-50",
              )}
            >
              <span className="inline-flex items-center gap-1">
                <Table size={13} weight="bold" />
                Table
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetViewMode("kanban")}
              className={cn(
                "h-full border-l border-gray-200 px-3 text-[12px] font-medium transition-colors cursor-pointer",
                viewMode === "kanban"
                  ? "bg-gray-100 text-gray-900 font-semibold"
                  : "text-gray-500 hover:bg-gray-50",
              )}
            >
              <span className="inline-flex items-center gap-1">
                <Kanban size={13} weight="bold" />
                Kanban
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Right: Filters and Actions */}
      <div className="flex flex-wrap items-center gap-2.5 ml-auto">
        <span className="flex items-center gap-1 text-xs font-semibold text-gray-500">
          <Funnel size={13} weight="bold" />
          Filters
        </span>

        {/* Project Filter */}
        {projectOptions.length > 0 && (
          <CustomSelect
            value={filterProject}
            onChange={setFilterProject}
            options={[{ value: allConstant, label: "All Projects" }, ...projectOptions.map((p) => ({ value: p, label: p }))]}
            className={cn(
              "h-8 w-auto min-w-[130px] max-w-[180px] rounded-md px-2.5 py-1 text-xs font-semibold",
              filterProject !== allConstant
                ? "border-blue-300 bg-blue-50 text-blue-700 font-bold"
                : "border-gray-200 bg-white text-gray-700",
            )}
          />
        )}

        {/* Status Filter */}
        <CustomSelect
          value={filterStatus}
          onChange={setFilterStatus}
          options={[
            { value: allConstant, label: "All Statuses" },
            { value: "Passed", label: "Passed" },
            { value: "Failed", label: "Failed" },
            { value: "Blocked", label: "Blocked" },
            { value: "Pending", label: "Pending" },
          ]}
          className={cn(
            "h-8 w-auto min-w-[130px] rounded-md px-2.5 py-1 text-xs font-semibold",
            filterStatus !== allConstant
              ? "border-blue-300 bg-blue-50 text-blue-700 font-bold"
              : "border-gray-200 bg-white text-gray-700",
          )}
        />

        {(filterProject !== allConstant || filterStatus !== allConstant) && (
          <button
            type="button"
            onClick={() => {
              setFilterProject(allConstant);
              setFilterStatus(allConstant);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-md bg-gray-100 px-2.5 text-xs font-bold text-gray-600 transition hover:bg-gray-200 cursor-pointer"
          >
            <X size={11} weight="bold" />
            Clear
          </button>
        )}

        <div className="h-4 w-px bg-gray-200 hidden sm:block" />

        <span className="text-xs font-medium text-gray-400 hidden sm:inline">
          {suitesCount} suite{suitesCount === 1 ? "" : "s"}
        </span>
      </div>
    </div>
  );
}
