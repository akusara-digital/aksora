"use client";

import { CaretDown, Lock } from "@phosphor-icons/react";
import { cn, formatDate, formatDisplayText } from "@/lib/utils";
import {
  ROW_H,
  LABEL_W,
  GANTT_LEGEND_ITEMS,
  canEditTimeline,
  computeProgress,
  computeStatusBreakdown,
  diffDays,
  getItemKey,
  getItemNavigationLink,
  parseDate,
} from "./gantt-helpers";
import type {
  EnhancedEditModalState,
  GanttData,
  GanttItem,
  TimelineRow,
  Tooltip,
  ViewMode,
} from "./gantt-helpers";

type SectionedRow =
  | { kind: "header"; type: "sprint" | "plan" | "task"; label: string; count: number; expanded: boolean }
  | { kind: "item"; item: GanttItem; dataIndex: number };

interface SubHeaderItem {
  colStart: number;
  colSpan: number;
  label: string;
  sublabel?: string;
  isToday?: boolean;
  nonWorkLabel?: string;
}

interface TopHeaderItem {
  colStart: number;
  colSpan: number;
  label: string;
}

interface RowGeometry {
  item: TimelineRow;
  idx: number;
  left: number;
  right: number;
  width: number;
  top: number;
  centerY: number;
}

interface GanttTimelineProps {
  loading: boolean;
  viewMode: ViewMode;
  totalWidth: number;
  totalCols: number;
  dayPx: number;
  renderedRowHeight: number;
  sectionedRows: SectionedRow[];
  timelineRows: TimelineRow[];
  visibleTimelineRows: { item: TimelineRow; idx: number }[];
  visibleRowGeometry: RowGeometry[];
  rowGeometryByKey: Map<string, RowGeometry>;
  visibleRowGeometryByKey: Map<string, RowGeometry>;
  itemRowOffsets: number[];
  topHeader: TopHeaderItem[];
  subHeader: SubHeaderItem[];
  nonWorkdayCols: { col: number; label: string }[];
  currentTimeOffset: number;
  displayItems: GanttItem[];
  hoveredItemKey: string | null;
  setHoveredItemKey: (k: string | null) => void;
  hoveredDescendantKeys: Set<string>;
  conflictMap: Map<string, number>;
  data: GanttData | null;
  userRole: string;
  dragPreview: { key: string; start: string; end: string } | null;
  setTooltip: (t: Tooltip) => void;
  setEditModal: (m: EnhancedEditModalState | null) => void;
  handleDragStart: (e: React.MouseEvent, item: GanttItem, type: "move" | "resize-start" | "resize-end") => void;
  wasDraggingRef: React.MutableRefObject<boolean>;
  toggleSection: (type: "sprint" | "plan" | "task") => void;
  bodyRef: React.RefObject<HTMLDivElement | null>;
  headerRef: React.RefObject<HTMLDivElement | null>;
  rowAreaRef: React.RefObject<HTMLDivElement | null>;
  yearScrollTarget: Date;
  timelineViewportWidth: number;
  setTimelineViewportWidth: (fn: (prev: number) => number) => void;
  viewStart: Date;
  scrollToDate: (d: Date, behavior?: ScrollBehavior, align?: "start" | "center") => void;
}

const BAR_HEIGHT = 26;

export function GanttTimeline({
  loading,
  totalWidth,
  dayPx,
  renderedRowHeight,
  sectionedRows,
  visibleTimelineRows,
  visibleRowGeometry,
  rowGeometryByKey,
  visibleRowGeometryByKey,
  itemRowOffsets,
  topHeader,
  subHeader,
  nonWorkdayCols,
  currentTimeOffset,
  displayItems,
  hoveredItemKey,
  setHoveredItemKey,
  hoveredDescendantKeys,
  conflictMap,
  data,
  userRole,
  setTooltip,
  setEditModal,
  handleDragStart,
  wasDraggingRef,
  toggleSection,
  bodyRef,
  headerRef,
  rowAreaRef,
}: GanttTimelineProps) {
  if (loading) {
    return (
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white animate-pulse">
        <div className="h-14 bg-gray-100" />
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-11 border-t border-gray-100 bg-white" />
        ))}
      </div>
    );
  }

  const openModalForItem = (item: GanttItem) => {
    if (wasDraggingRef.current) return;
    const itemKey = getItemKey(item);
    const prog = data ? computeProgress(item, data) : 0;
    const statusBreakdown = data ? computeStatusBreakdown(item, data) : [];
    setEditModal({
      key: itemKey,
      item,
      startDate: item.startDate,
      endDate: item.endDate,
      canEdit: canEditTimeline(userRole),
      navigationLink: getItemNavigationLink(item),
      progress: prog,
      statusBreakdown,
    });
  };

  return (
    <div className="relative flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white">
      {/* Sticky timeline header */}
      <div className="sticky top-0 z-20 flex border-b border-gray-200 bg-gray-50">
        <div
          className="flex shrink-0 items-end border-r border-gray-200 px-4 pb-2.5 pt-3"
          style={{ width: LABEL_W }}
        >
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Item</span>
        </div>
        <div ref={headerRef} className="flex-1 select-none overflow-hidden" style={{ scrollBehavior: "auto" }}>
          <div style={{ width: totalWidth, minWidth: totalWidth, position: "relative" }}>
            {nonWorkdayCols.map(({ col }) => (
              <div
                key={`hnwd-${col}`}
                className="pointer-events-none absolute bottom-0 top-0 bg-slate-100"
                style={{ left: col * dayPx, width: dayPx }}
              />
            ))}
            <div className="relative h-7 border-b border-gray-200">
              {topHeader.map((h, i) => (
                <div
                  key={i}
                  className="absolute bottom-0 top-0 flex items-center overflow-hidden border-l border-gray-200 pl-2.5 text-left"
                  style={{ left: h.colStart * dayPx, width: h.colSpan * dayPx }}
                >
                  <span className="whitespace-nowrap text-[11px] font-bold uppercase tracking-wider text-gray-600">
                    {h.label}
                  </span>
                </div>
              ))}
            </div>
            <div className="relative h-8">
              {subHeader.map((h, i) => (
                <div
                  key={i}
                  className={cn(
                    "absolute bottom-0 top-0 flex flex-col items-center justify-center overflow-hidden border-l text-center",
                    h.isToday
                      ? "border-blue-600 bg-blue-600 text-white"
                      : h.nonWorkLabel
                      ? "border-gray-200 bg-slate-100 text-slate-400"
                      : "border-gray-200/80 text-gray-600"
                  )}
                  style={{ left: h.colStart * dayPx, width: h.colSpan * dayPx }}
                  onMouseMove={h.nonWorkLabel ? (e) => setTooltip({ x: e.clientX, y: e.clientY, text: h.nonWorkLabel! }) : undefined}
                  onMouseLeave={h.nonWorkLabel ? () => setTooltip(null) : undefined}
                >
                  <span className="text-xs font-semibold leading-none">{h.label}</span>
                  {h.sublabel && (
                    <span className={cn("mt-0.5 text-[10px] leading-none", h.isToday ? "text-blue-100" : "text-gray-400")}>
                      {h.sublabel}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div ref={rowAreaRef} className="relative flex" style={{ height: renderedRowHeight }}>
        {/* Left label column */}
        <div
          className="relative z-10 shrink-0 border-r border-gray-200 bg-white"
          style={{ width: LABEL_W, height: renderedRowHeight }}
        >
          {(() => {
            let yPos = 0;
            return sectionedRows.map((row) => {
              if (row.kind === "header") {
                const top = yPos * ROW_H;
                yPos++;
                return (
                  <button
                    key={`section-${row.type}`}
                    type="button"
                    onClick={() => toggleSection(row.type)}
                    className="absolute left-0 right-0 flex select-none items-center gap-2 border-b border-gray-200 bg-slate-50 px-3.5 text-left transition-colors hover:bg-slate-100"
                    style={{ top, height: ROW_H }}
                  >
                    <CaretDown
                      size={12}
                      weight="bold"
                      className={cn("text-slate-500 transition-transform duration-150", !row.expanded && "-rotate-90")}
                    />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                      {row.label}
                    </span>
                    <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded bg-slate-200/80 px-1.5 text-[11px] font-semibold text-slate-700">
                      {row.count}
                    </span>
                  </button>
                );
              }
              yPos++;
              return null;
            });
          })()}

          {visibleTimelineRows.map(({ item, idx }) => {
            const actualRow = itemRowOffsets[idx] ?? idx;
            const itemKey = getItemKey(item);
            const isHovered = hoveredItemKey === itemKey;
            return (
              <div
                key={`lbl-${item.type}-${item.id}`}
                onClick={() => openModalForItem(item)}
                onMouseEnter={() => setHoveredItemKey(itemKey)}
                onMouseLeave={() => setHoveredItemKey(null)}
                className={cn(
                  "absolute left-0 right-0 flex cursor-pointer items-center gap-2.5 border-b border-gray-100 px-3.5 transition-colors",
                  item.depth === 1 && "pl-8",
                  isHovered ? "bg-slate-100" : actualRow % 2 === 1 ? "bg-gray-50/50" : "bg-white"
                )}
                style={{ top: actualRow * ROW_H, height: ROW_H }}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold leading-tight text-gray-900">{item.label}</p>
                  {item.sublabel && (
                    <p className="mt-0.5 truncate text-[11px] text-gray-400">
                      {item.sublabel}
                      {item.relatedSprint ? ` · ${item.relatedSprint}` : ""}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-[10px] font-medium text-gray-500">
                  {formatDisplayText(item.status)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Scrollable timeline grid */}
        <div
          ref={bodyRef}
          className="relative flex-1 overflow-x-auto overflow-y-hidden"
          style={{ scrollBehavior: "auto", height: renderedRowHeight }}
        >
          <div style={{ width: totalWidth, minWidth: totalWidth, position: "relative", height: renderedRowHeight }}>
            {/* Non-working day shading */}
            {nonWorkdayCols.map(({ col, label }) => (
              <div
                key={`nwd-${col}`}
                className="pointer-events-auto absolute bottom-0 top-0 z-[1] cursor-default bg-slate-100/70"
                style={{ left: col * dayPx, width: dayPx }}
                onMouseMove={(e) => setTooltip({ x: e.clientX, y: e.clientY, text: label })}
                onMouseLeave={() => setTooltip(null)}
              />
            ))}

            {/* Today vertical marker */}
            {currentTimeOffset >= 0 && currentTimeOffset <= totalWidth && (
              <div
                className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-blue-600"
                style={{ left: currentTimeOffset }}
              />
            )}

            {/* Section header strips */}
            {(() => {
              let yPos = 0;
              return sectionedRows.map((row) => {
                if (row.kind === "header") {
                  const top = yPos * ROW_H;
                  yPos++;
                  return (
                    <div
                      key={`hdr-bg-${row.type}`}
                      className="absolute left-0 right-0 border-b border-gray-200 bg-slate-50"
                      style={{ top, height: ROW_H }}
                    />
                  );
                }
                yPos++;
                return null;
              });
            })()}

            {/* Row stripes */}
            {visibleTimelineRows.map(({ item, idx }) => {
              const actualRow = itemRowOffsets[idx] ?? idx;
              const isHovered = hoveredItemKey === getItemKey(item);
              return (
                <div
                  key={`bg-${idx}`}
                  className={cn(
                    "absolute left-0 right-0 border-b border-gray-100 transition-colors",
                    isHovered ? "bg-slate-100/80" : actualRow % 2 === 1 ? "bg-gray-50/50" : "bg-transparent"
                  )}
                  style={{ top: actualRow * ROW_H, height: ROW_H }}
                />
              );
            })}

            {/* Column dividers */}
            {subHeader.map((h, i) => (
              <div
                key={`div-${i}`}
                className="pointer-events-none absolute bottom-0 top-0 z-[2] w-px bg-gray-200/70"
                style={{ left: h.colStart * dayPx }}
              />
            ))}

            {/* Dependency lines */}
            <svg className="pointer-events-none absolute inset-0 z-[3]" width={totalWidth} height={renderedRowHeight}>
              {visibleRowGeometry.map((row) => {
                if (!row.item.parentKey) return null;
                const parent = visibleRowGeometryByKey.get(row.item.parentKey) ?? rowGeometryByKey.get(row.item.parentKey);
                if (!parent) return null;
                const lineKey = getItemKey(row.item);
                const isRelated = !hoveredItemKey || hoveredDescendantKeys.has(lineKey) || hoveredDescendantKeys.has(row.item.parentKey);
                const x1 = parent.left + parent.width;
                const y1 = parent.centerY;
                const x2 = row.left;
                const y2 = row.centerY;
                const midX = Math.max(x1 + 20, x2 - 20);
                const curve = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
                return (
                  <g key={`dep-${row.idx}`}>
                    <path
                      d={curve}
                      fill="none"
                      stroke="#94A3B8"
                      strokeOpacity={isRelated ? 0.85 : 0.25}
                      strokeWidth={isRelated ? 1.5 : 1}
                    />
                    <circle cx={x2} cy={y2} r={2.5} fill="#64748B" fillOpacity={isRelated ? 0.9 : 0.25} />
                  </g>
                );
              })}
            </svg>

            {/* Empty state */}
            {displayItems.length === 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-8 top-36 z-[4] flex items-center justify-center">
                <div className="rounded-lg border border-gray-200 bg-white px-5 py-3 text-center">
                  <p className="text-sm font-semibold text-gray-700">No scheduled items in this period</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Add start &amp; end dates to Sprints, Test Plans, or Tasks to display them here.
                  </p>
                </div>
              </div>
            )}

            {/* Solid Bars & Milestones */}
            {visibleRowGeometry.map((row) => {
              const item = row.item;
              const durationDays = Math.max(1, diffDays(parseDate(item.startDate), parseDate(item.endDate)) + 1);
              const isMilestone = durationDays === 1;
              const dateRange = isMilestone
                ? `${formatDate(item.startDate)} · 1 day`
                : `${formatDate(item.startDate)} – ${formatDate(item.endDate)} · ${durationDays} days`;
              const itemKey = getItemKey(item);
              const isHovered = hoveredItemKey === itemKey;
              const isRelated = hoveredDescendantKeys.has(itemKey);
              const isConflicted = (conflictMap.get(itemKey) ?? 0) > 0;
              const progress = row.item.progress;

              if (isMilestone) {
                const size = 16;
                return (
                  <div
                    key={`bar-${item.type}-${item.id}`}
                    className="absolute z-[5] flex items-center justify-center"
                    style={{
                      top: row.centerY - size / 2,
                      height: size,
                      left: row.left + row.width / 2 - size / 2,
                      width: size,
                    }}
                  >
                    <div
                      className={cn(
                        "h-full w-full rotate-45 cursor-pointer rounded-[2px] transition-transform",
                        hoveredItemKey && !isRelated ? "opacity-30" : "opacity-100",
                        isHovered && "scale-110 ring-2 ring-slate-900/25"
                      )}
                      style={{ backgroundColor: item.color }}
                      onClick={() => openModalForItem(item)}
                      onMouseMove={(e) => {
                        setHoveredItemKey(itemKey);
                        setTooltip({ x: e.clientX, y: e.clientY, text: `${item.label} · ${dateRange}` });
                      }}
                      onMouseLeave={() => {
                        setHoveredItemKey(null);
                        setTooltip(null);
                      }}
                    />
                  </div>
                );
              }

              return (
                <div
                  key={`bar-${item.type}-${item.id}`}
                  className="absolute z-[5] flex items-center"
                  style={{ top: row.top, height: BAR_HEIGHT, left: row.left, width: row.width }}
                >
                  <div
                    className={cn(
                      "group/bar relative flex h-full w-full select-none items-center overflow-hidden rounded-md px-2.5 text-white transition-opacity",
                      canEditTimeline(userRole) ? "cursor-grab" : "cursor-pointer",
                      hoveredItemKey && !isRelated ? "opacity-30" : "opacity-100",
                      isHovered && "ring-2 ring-slate-900/25"
                    )}
                    style={{ backgroundColor: item.color }}
                    onMouseDown={(e) => handleDragStart(e, item, "move")}
                    onClick={() => openModalForItem(item)}
                    onMouseMove={(e) => {
                      setHoveredItemKey(itemKey);
                      setTooltip({ x: e.clientX, y: e.clientY, text: `${item.label} · ${dateRange}` });
                    }}
                    onMouseLeave={() => {
                      setHoveredItemKey(null);
                      setTooltip(null);
                    }}
                  >
                    {progress > 0 && progress < 100 && (
                      <div
                        className="pointer-events-none absolute bottom-0 left-0 top-0 bg-black/15"
                        style={{ width: `${progress}%` }}
                      />
                    )}
                    {canEditTimeline(userRole) && (
                      <>
                        <div
                          className="absolute bottom-0 left-0 top-0 z-10 w-2 cursor-col-resize transition-colors hover:bg-white/25"
                          onMouseDown={(e) => handleDragStart(e, item, "resize-start")}
                        />
                        <div
                          className="absolute bottom-0 right-0 top-0 z-10 w-2 cursor-col-resize transition-colors hover:bg-white/25"
                          onMouseDown={(e) => handleDragStart(e, item, "resize-end")}
                        />
                      </>
                    )}
                    {!canEditTimeline(userRole) && (
                      <div className="absolute right-1.5 top-1/2 z-10 -translate-y-1/2 text-white/70">
                        <Lock size={10} weight="bold" />
                      </div>
                    )}
                    <span className="relative z-[1] truncate whitespace-nowrap text-xs font-semibold">
                      {row.width > 64 ? item.label : ""}
                    </span>
                    {row.width > 180 && (
                      <span className="relative z-[1] ml-2 truncate whitespace-nowrap text-[10px] text-white/80">
                        {formatDate(item.startDate)} – {formatDate(item.endDate)}
                      </span>
                    )}
                    <div className="relative z-[1] ml-auto flex items-center gap-1.5 pl-2">
                      {progress > 0 && row.width > 110 && (
                        <span className="text-[10px] font-semibold text-white/90">{progress}%</span>
                      )}
                      {isConflicted && (
                        <span
                          className="inline-flex h-4 min-w-4 items-center justify-center rounded bg-black/25 px-1 text-[10px] font-bold text-white"
                          title="Overlapping schedule"
                        >
                          !
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compact Solid Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-gray-200 bg-gray-50 px-4 py-2.5 text-[11px] font-medium text-gray-600">
        <div className="flex items-center gap-1.5">
          <span className="h-3.5 w-0.5 shrink-0 bg-blue-600" />
          <span>Today</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 shrink-0 rotate-45 rounded-[1px] bg-slate-600" />
          <span>Milestone</span>
        </div>
        <span className="h-3 w-px bg-gray-300" />
        {GANTT_LEGEND_ITEMS.map((entry) => (
          <div key={entry.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 shrink-0 rounded-xs" style={{ backgroundColor: entry.color }} />
            <span>{entry.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
