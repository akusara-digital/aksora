"use client";

import React from "react";
import Link from "next/link";
import {
  Play,
  PencilSimple,
  Trash,
  ArrowSquareOut,
  Calendar,
  User,
  Checks,
  CaretUp,
  CaretDown,
} from "@phosphor-icons/react";
import { cn, formatDate } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import type { TestPlanItem } from "./test-plan-kanban-board";

export type TestPlanSortKey = "title" | "project" | "sprint" | "caseCount" | "passRate" | "status" | "assignee";

export interface TestPlanTableProps {
  plans: TestPlanItem[];
  onSelectPlan?: (plan: TestPlanItem) => void;
  onEditPlan?: (plan: TestPlanItem) => void;
  onDeletePlan?: (plan: TestPlanItem) => void;
  onRunPlan?: (plan: TestPlanItem) => void;
  pageOffset?: number;
  sortBy?: TestPlanSortKey | null;
  sortDir?: "asc" | "desc";
  onSort?: (key: TestPlanSortKey) => void;
}

const STATUS_BADGES: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700 border-gray-200",
  active: "bg-blue-50 text-blue-700 border-blue-200",
  in_progress: "bg-amber-50 text-amber-700 border-amber-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  archived: "bg-slate-100 text-slate-600 border-slate-200",
};

export function TestPlanTable({
  plans,
  onSelectPlan,
  onEditPlan,
  onDeletePlan,
  onRunPlan,
  pageOffset = 0,
  sortBy = null,
  sortDir = "asc",
  onSort,
}: TestPlanTableProps) {
  if (plans.length === 0) {
    return (
      <EmptyState
        icon={<Checks size={24} weight="bold" />}
        title="No test plans found"
        description="Create a test plan or change your filters to see plans."
      />
    );
  }

  return (
    <div className="overflow-x-auto border border-gray-200 bg-white">
      <table className="w-full min-w-[950px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50/70 text-[11px] font-bold uppercase tracking-wider text-gray-500">
            <th className="w-12 py-3 px-4 text-center">No.</th>
            {(
              [
                ["title", "Test Plan", "py-3 px-4"],
                ["project", "Project", "py-3 px-3"],
                ["sprint", "Sprint", "py-3 px-3"],
              ] as const
            ).map(([key, label, cls]) => (
              <th key={key} className={cls}>
                {onSort ? (
                  <button type="button" onClick={() => onSort(key)} className="inline-flex items-center gap-1 uppercase hover:text-gray-800 cursor-pointer">
                    <span>{label}</span>
                    {sortBy === key && (sortDir === "asc" ? <CaretUp size={11} weight="bold" /> : <CaretDown size={11} weight="bold" />)}
                  </button>
                ) : label}
              </th>
            ))}
            <th className="py-3 px-3">Schedule</th>
            {(
              [
                ["caseCount", "Suites & Cases"],
                ["passRate", "Progress"],
                ["status", "Status"],
                ["assignee", "Assignee"],
              ] as const
            ).map(([key, label]) => (
              <th key={key} className="py-3 px-3">
                {onSort ? (
                  <button type="button" onClick={() => onSort(key)} className="inline-flex items-center gap-1 uppercase hover:text-gray-800 cursor-pointer">
                    <span>{label}</span>
                    {sortBy === key && (sortDir === "asc" ? <CaretUp size={11} weight="bold" /> : <CaretDown size={11} weight="bold" />)}
                  </button>
                ) : label}
              </th>
            ))}
            <th className="py-3 px-4 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {plans.map((plan, idx) => {
            const statusKey = String(plan.status || "draft").toLowerCase().replace(/\s+/g, "_");
            const badgeClass = STATUS_BADGES[statusKey] || STATUS_BADGES.draft;
            const passRate =
              plan.caseCount > 0
                ? Math.round((plan.passedCount / plan.caseCount) * 100)
                : 0;

            return (
              <tr
                key={plan.id}
                className="group hover:bg-blue-50/30 transition-colors cursor-pointer"
                onClick={() => onSelectPlan?.(plan)}
              >
                <td className="py-3.5 px-4 text-center text-xs font-medium text-gray-500">
                  {pageOffset + idx + 1}
                </td>
                {/* Plan Name */}
                <td className="py-3.5 px-4 font-semibold text-gray-900 group-hover:text-blue-600 transition">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-gray-900 line-clamp-1">{plan.title}</span>
                    <Link
                      href={`/test-plans/${plan.publicToken || plan.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="opacity-0 group-hover:opacity-100 transition text-gray-400 hover:text-blue-600"
                      title="Open Detail"
                    >
                      <ArrowSquareOut size={13} weight="bold" />
                    </Link>
                  </div>
                  {plan.scope && (
                    <p className="text-[11px] font-normal text-gray-500 line-clamp-1 mt-0.5">
                      {plan.scope}
                    </p>
                  )}
                </td>

                {/* Project */}
                <td className="py-3.5 px-3">
                  <span className="inline-block rounded bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                    {plan.project || "General"}
                  </span>
                </td>

                {/* Sprint */}
                <td className="py-3.5 px-3">
                  {plan.sprint ? (
                    <span className="inline-block rounded bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
                      {plan.sprint}
                    </span>
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>

                {/* Schedule */}
                <td className="py-3.5 px-3 whitespace-nowrap text-gray-600">
                  {plan.startDate || plan.endDate ? (
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <Calendar size={13} weight="bold" className="text-gray-400 shrink-0" />
                      <span>
                        {plan.startDate ? formatDate(plan.startDate) : "Any"}
                        {" - "}
                        {plan.endDate ? formatDate(plan.endDate) : "Ongoing"}
                      </span>
                    </div>
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>

                {/* Suites & Cases */}
                <td className="py-3.5 px-3 whitespace-nowrap font-medium text-gray-700">
                  <span>{plan.suiteCount} suites</span>
                  <span className="text-gray-400 mx-1">·</span>
                  <span className="text-gray-500">{plan.caseCount} cases</span>
                </td>

                {/* Progress */}
                <td className="py-3.5 px-3 min-w-[130px]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-gray-500">
                      <span>{passRate}% pass</span>
                      <span>{plan.passedCount}/{plan.caseCount}</span>
                    </div>
                    {plan.caseCount > 0 ? (
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                        {plan.passedCount > 0 && (
                          <div
                            style={{ width: `${(plan.passedCount / plan.caseCount) * 100}%` }}
                            className="bg-emerald-500"
                          />
                        )}
                        {plan.failedCount > 0 && (
                          <div
                            style={{ width: `${(plan.failedCount / plan.caseCount) * 100}%` }}
                            className="bg-rose-500"
                          />
                        )}
                        {plan.blockedCount > 0 && (
                          <div
                            style={{ width: `${(plan.blockedCount / plan.caseCount) * 100}%` }}
                            className="bg-amber-500"
                          />
                        )}
                        {plan.pendingCount > 0 && (
                          <div
                            style={{ width: `${(plan.pendingCount / plan.caseCount) * 100}%` }}
                            className="bg-gray-300"
                          />
                        )}
                      </div>
                    ) : (
                      <div className="h-1.5 w-full rounded-full bg-gray-100" />
                    )}
                  </div>
                </td>

                {/* Status */}
                <td className="py-3.5 px-3 whitespace-nowrap">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold capitalize",
                      badgeClass,
                    )}
                  >
                    {statusKey.replace("_", " ")}
                  </span>
                </td>

                {/* Assignee */}
                <td className="py-3.5 px-3 text-gray-600">
                  {plan.assignee ? (
                    <div className="flex items-center gap-1.5 max-w-[110px] truncate" title={plan.assignee}>
                      <User size={13} weight="bold" className="text-gray-400 shrink-0" />
                      <span className="truncate">{plan.assignee}</span>
                    </div>
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>

                {/* Actions */}
                <td className="py-3.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1.5">
                    {onRunPlan && (
                      <button
                        type="button"
                        onClick={() => onRunPlan(plan)}
                        className="inline-flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-xs font-bold text-white hover:bg-blue-700 transition shadow-2xs cursor-pointer"
                        title="Run Plan"
                      >
                        <Play size={11} weight="bold" />
                        <span>Run</span>
                      </button>
                    )}

                    {onEditPlan && (
                      <button
                        type="button"
                        onClick={() => onEditPlan(plan)}
                        className="h-7 w-7 rounded border border-gray-200 bg-white flex items-center justify-center text-gray-500 hover:bg-gray-50 hover:text-gray-900 transition shadow-2xs cursor-pointer"
                        title="Edit Plan"
                      >
                        <PencilSimple size={13} weight="bold" />
                      </button>
                    )}

                    {onDeletePlan && (
                      <button
                        type="button"
                        onClick={() => onDeletePlan(plan)}
                        className="h-7 w-7 rounded border border-gray-200 bg-white flex items-center justify-center text-gray-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition shadow-2xs cursor-pointer"
                        title="Delete Plan"
                      >
                        <Trash size={13} weight="bold" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
