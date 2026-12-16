"use client";

import { createPortal } from "react-dom";
import { useRef, useEffect } from "react";
import { CaretLeft, CaretRight, CaretDown } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import type { GanttFilter, ViewMode } from "./gantt-helpers";

interface GanttToolbarProps {
  filter: GanttFilter;
  setFilter: (f: GanttFilter) => void;
  hideCompleted: boolean;
  setHideCompleted: (fn: (h: boolean) => boolean) => void;
  myItemsOnly: boolean;
  setMyItemsOnly: (fn: (m: boolean) => boolean) => void;
  viewMode: ViewMode;
  setViewMode: (m: ViewMode) => void;
  focusDate: Date;
  setFocusDate: (d: Date) => void;
  onStepPeriod: (delta: -1 | 1) => void;
  onJumpToday: () => void;
  periodLabel: string;
  periodPickerOpen: boolean;
  setPeriodPickerOpen: (fn: (o: boolean) => boolean) => void;
  periodPickerAnchor: { x: number; y: number } | null;
  setPeriodPickerAnchor: (a: { x: number; y: number } | null) => void;
  periodPickerYear: number;
  setPeriodPickerYear: (fn: (y: number) => number) => void;
  monthOptions: string[];
}

export function GanttToolbar({
  filter,
  setFilter,
  hideCompleted,
  setHideCompleted,
  myItemsOnly,
  setMyItemsOnly,
  viewMode,
  setViewMode,
  focusDate,
  setFocusDate,
  onStepPeriod,
  onJumpToday,
  periodLabel,
  periodPickerOpen,
  setPeriodPickerOpen,
  periodPickerAnchor,
  setPeriodPickerAnchor,
  periodPickerYear,
  setPeriodPickerYear,
  monthOptions,
}: GanttToolbarProps) {
  const periodPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!periodPickerOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!periodPickerRef.current) return;
      if (!periodPickerRef.current.contains(event.target as Node)) setPeriodPickerOpen(() => false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPeriodPickerOpen(() => false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [periodPickerOpen, setPeriodPickerOpen]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <CustomSelect
        value={filter}
        onChange={(v) => setFilter(v as GanttFilter)}
        options={[
          { value: "all", label: "All items" },
          { value: "sprint", label: "Sprints" },
          { value: "plan", label: "Test plans" },
          { value: "task", label: "Tasks" },
        ]}
        className="h-9 min-w-[136px] rounded-lg border-gray-200 px-3 text-xs font-semibold text-gray-700"
      />

      <div className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => setHideCompleted((h) => !h)}
          className={cn(
            "h-9 rounded-lg border px-3 text-xs font-semibold transition",
            hideCompleted
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
          )}
        >
          {hideCompleted ? "Active only" : "All statuses"}
        </button>
        <button
          type="button"
          onClick={() => setMyItemsOnly((m) => !m)}
          className={cn(
            "h-9 rounded-lg border px-3 text-xs font-semibold transition",
            myItemsOnly
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
          )}
        >
          {myItemsOnly ? "Mine" : "Team"}
        </button>
      </div>

      <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white">
        <button
          type="button"
          aria-label="Previous period"
          onClick={() => onStepPeriod(-1)}
          className="flex h-9 w-8 items-center justify-center border-r border-gray-200 text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
        >
          <CaretLeft size={13} weight="bold" />
        </button>
        <button
          type="button"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setPeriodPickerAnchor({ x: rect.left, y: rect.bottom });
            setPeriodPickerOpen((open) => !open);
          }}
          className="flex h-9 min-w-[112px] items-center justify-between gap-2 px-3 text-xs font-semibold text-gray-800 transition hover:bg-gray-50"
        >
          <span>{periodLabel}</span>
          <CaretDown size={11} weight="bold" className={cn("text-gray-400 transition-transform", periodPickerOpen && "rotate-180")} />
        </button>
        <button
          type="button"
          aria-label="Next period"
          onClick={() => onStepPeriod(1)}
          className="flex h-9 w-8 items-center justify-center border-l border-gray-200 text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
        >
          <CaretRight size={13} weight="bold" />
        </button>
      </div>

      <button
        type="button"
        onClick={onJumpToday}
        className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 hover:text-gray-900"
      >
        Today
      </button>

      <div className="inline-flex h-9 items-center rounded-lg bg-gray-100 p-0.5">
        {(["month", "year"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setViewMode(m)}
            className={cn(
              "h-8 rounded-md px-3 text-xs font-semibold capitalize transition",
              viewMode === m ? "bg-blue-600 text-white" : "text-gray-600 hover:text-gray-900"
            )}
          >
            {m}
          </button>
        ))}
      </div>

      {periodPickerOpen && typeof document !== "undefined" && createPortal(
        <div
          ref={periodPickerRef}
          className="fixed z-[9999] w-72 rounded-lg border border-gray-200 bg-white p-3.5 shadow-lg"
          style={{ left: Math.max(12, Math.min(periodPickerAnchor?.x ?? 0, window.innerWidth - 300)), top: (periodPickerAnchor?.y ?? 0) + 6 }}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPeriodPickerYear((y) => y - 1)}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
            >
              <CaretLeft size={12} weight="bold" />
            </button>
            <span className="text-sm font-bold text-gray-900">{periodPickerYear}</span>
            <button
              type="button"
              onClick={() => setPeriodPickerYear((y) => y + 1)}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
            >
              <CaretRight size={12} weight="bold" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {monthOptions.map((monthName, index) => {
              const isActive = viewMode === "month" && focusDate.getFullYear() === periodPickerYear && focusDate.getMonth() === index;
              return (
                <button
                  key={monthName}
                  type="button"
                  onClick={() => {
                    setFocusDate(new Date(periodPickerYear, index, 1));
                    setViewMode("month");
                    setPeriodPickerOpen(() => false);
                  }}
                  className={cn(
                    "h-8 rounded-md text-xs font-semibold transition",
                    isActive ? "bg-blue-600 text-white" : "bg-gray-50 text-gray-700 hover:bg-gray-100"
                  )}
                >
                  {monthName.slice(0, 3)}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5">
            <button
              type="button"
              onClick={() => {
                onJumpToday();
                setPeriodPickerOpen(() => false);
              }}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Jump to Today
            </button>
            <button
              type="button"
              onClick={() => setPeriodPickerOpen(() => false)}
              className="text-xs font-semibold text-gray-400 hover:text-gray-700"
            >
              Close
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
