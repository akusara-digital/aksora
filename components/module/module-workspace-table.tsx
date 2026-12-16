"use client";

import { useState, useMemo, useId, useRef } from "react";
import { useRouter } from "next/navigation";
import { CustomSelect } from "@/components/ui/custom-select";
import {
  DndContext,
  DragOverlay,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ModuleEmptyState } from "@/components/module/module-empty-state";
import { ModulePagination } from "@/components/module/module-pagination";
import { UI_FLAGS } from "@/lib/ui-feature-flags";
import { PAGE_SIZE } from "@/lib/pagination";
import { CheckSquare, Square, MinusSquare, Trash, ArrowsClockwise } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { PushToJiraModal } from "@/components/bugs/push-to-jira-modal";
import { ProviderLogo } from "@/components/integrations/provider-logo";
import { cn } from "@/lib/utils";
import type { ModuleKey } from "@/lib/modules";
import { SortableRow, type TableRow, type Column } from "@/components/module/module-workspace-table-row";

type ModuleWorkspaceTableProps = {
  module: ModuleKey;
  shortTitle: string;
  visibleRows: TableRow[];
  visibleColumns: Column[];
  safePage: number;
  totalPages: number;
  totalItems: number;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  pendingDeleteId: string | number | null;
  onAdd: () => void;
  onEditRow: (row: TableRow) => void;
  onViewRow: (row: TableRow) => void;
  onDeleteRow: (row: TableRow) => void;
  onReopenRow: (row: TableRow) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onGoToPage?: (page: number) => void;
  selectedIds?: Set<string | number>;
  onToggleSelect?: (id: string | number) => void;
  onToggleSelectAll?: () => void;
  onBulkDelete?: () => void;
  onBulkStatusChange?: (status: string) => void;
  onBulkAssign?: (assignee: string) => void;
  onInlineUpdate?: (rowId: string | number, field: string, value: string) => void;
  statusOptions?: Array<{ value: string; label: string }>;
  assigneeOptions?: Array<{ value: string; label: string }>;
  priorityOptions?: Array<{ value: string; label: string }>;
  onReorder?: (rowId: string | number, newIndex: number) => void;
  reorderable?: boolean;
};

/* Main Table */
export function ModuleWorkspaceTable({
  module,
  shortTitle,
  visibleRows,
  visibleColumns,
  safePage,
  totalPages,
  totalItems,
  canAdd,
  canEdit,
  canDelete,
  pendingDeleteId,
  onAdd,
  onEditRow,
  onViewRow,
  onDeleteRow,
  onReopenRow,
  onPrevPage,
  onNextPage,
  onGoToPage,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onBulkDelete,
  onBulkStatusChange,
  onBulkAssign,
  onInlineUpdate,
  statusOptions,
  assigneeOptions,
  priorityOptions,
  onReorder,
  reorderable,
}: ModuleWorkspaceTableProps) {
  const dndId = useId();
  const router = useRouter();
  const hasSelection = selectedIds && selectedIds.size > 0;
  const allSelected = visibleRows.length > 0 && selectedIds && visibleRows.every((row) => selectedIds.has(row.id));
  const someSelected = selectedIds && selectedIds.size > 0 && !allSelected;
  const [activeRow, setActiveRow] = useState<TableRow | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);
  const getRowDateKey = (row: TableRow) =>
    module === "work-logs" ? String(row.date || "").slice(0, 10) || "no-date" : null;

  const [bulkJiraModalOpen, setBulkJiraModalOpen] = useState(false);
  const [bulkJiraPushing, setBulkJiraPushing] = useState(false);
  const [bulkJiraSyncing, setBulkJiraSyncing] = useState(false);

  const selectedBugs = useMemo(() => {
    if (module !== "bugs" || !selectedIds || selectedIds.size === 0) return [];
    return visibleRows.filter((r) => selectedIds.has(r.id));
  }, [module, visibleRows, selectedIds]);

  const unpushedBugs = useMemo(
    () => selectedBugs.filter((b) => !String(b.externalTicket || "").trim()),
    [selectedBugs],
  );

  const pushedBugs = useMemo(
    () => selectedBugs.filter((b) => Boolean(String(b.externalTicket || "").trim())),
    [selectedBugs],
  );

  const handleConfirmBulkPush = async (config: { assignee: string; environment: string; scope: string }) => {
    setBulkJiraPushing(true);
    try {
      const bugIds = unpushedBugs.map((b) => Number(b.id));
      const res = await fetch("/api/bugs/bulk-ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bugIds,
          assignee: config.assignee,
          environment: config.environment,
          scope: config.scope,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to bulk push bugs to Jira.");
      const count = json.data?.successCount || 0;
      toast(`Successfully pushed ${count} bug(s) to Jira!`, "success");
      setBulkJiraModalOpen(false);
      onToggleSelectAll?.();
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to bulk push bugs.", "error");
    } finally {
      setBulkJiraPushing(false);
    }
  };

  const handleBulkSyncJira = async () => {
    setBulkJiraSyncing(true);
    try {
      const bugIds = pushedBugs.map((b) => Number(b.id));
      const res = await fetch("/api/bugs/bulk-sync-jira", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bugIds }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to sync Jira statuses.");
      const { syncedCount, updatedCount } = json.data || {};
      if (updatedCount > 0) {
        toast(`Synced ${syncedCount} bug(s) from Jira (${updatedCount} status updated).`, "success");
      } else {
        toast(`Synced ${syncedCount} bug(s) from Jira. All statuses already up to date.`, "info");
      }
      onToggleSelectAll?.();
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to sync Jira statuses.", "error", {
        actionLabel: "Settings",
        duration: 5000,
        onAction: () => {
          router.push("/settings/integrations");
        },
      });
    } finally {
      setBulkJiraSyncing(false);
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  const sortableIds = useMemo(
    () => visibleRows.map((row) => `row-${row.id}`),
    [visibleRows],
  );

  // Virtual scrolling for large datasets
  const VIRTUALIZE_THRESHOLD = 50;
  const shouldVirtualize = visibleRows.length > VIRTUALIZE_THRESHOLD;
  const parentRef = useRef<HTMLDivElement>(null);
  // TanStack Virtual returns unstable functions here; the React Compiler skips memoization safely.
  // eslint-disable-next-line react-hooks/incompatible-library
  const rowVirtualizer = useVirtualizer({
    count: visibleRows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 48,
    overscan: 5,
    enabled: shouldVirtualize,
  });

  function handleDragStart(event: DragStartEvent) {
    const id = String(event.active.id).replace("row-", "");
    const idx = visibleRows.findIndex((r) => String(r.id) === id);
    if (idx >= 0) {
      setActiveRow(visibleRows[idx]);
      setActiveIndex(idx);
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveRow(null);
    setActiveIndex(-1);

    if (!over || active.id === over.id) return;

    const activeId = String(active.id).replace("row-", "");
    const overId = String(over.id).replace("row-", "");
    const oldIndex = visibleRows.findIndex((r) => String(r.id) === activeId);
    const newIndex = visibleRows.findIndex((r) => String(r.id) === overId);

    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

    if (onReorder) {
      onReorder(visibleRows[oldIndex].id, newIndex);
    }
  }

  const tableContent = (
    <table className="w-full min-w-[980px] border-collapse table-auto">
      <thead className="sticky top-0 z-10 bg-gray-50">
        <tr>
          {/* Drag handle column */}
          {UI_FLAGS.TABLE_ROW_DRAG_HANDLE && reorderable && onReorder && (
            <th className="border-b border-gray-200 w-8" />
          )}
          {/* Checkbox column */}
          {onToggleSelectAll && (
            <th className="border-b border-gray-200 px-3 py-2.5 text-center w-10">
              <button
                type="button"
                onClick={onToggleSelectAll}
                className="inline-flex items-center justify-center text-gray-400 hover:text-blue-600 transition"
                title={allSelected ? "Deselect all" : "Select all"}
              >
                {allSelected ? (
                  <CheckSquare size={16} weight="bold" className="text-blue-600" />
                ) : someSelected ? (
                  <MinusSquare size={16} weight="bold" className="text-blue-500" />
                ) : (
                  <Square size={16} weight="bold" />
                )}
              </button>
            </th>
          )}
          <th className="border-b border-gray-200 px-3 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wider text-gray-500 w-12">
            No.
          </th>
          {visibleColumns.map((column) => (
            <th
              key={column.key}
              className="border-b border-gray-200 px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-500"
            >
              {column.label}
            </th>
          ))}
          <th className="border-b border-gray-200 px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-500">
            Action
          </th>
        </tr>
      </thead>
      <tbody>
        {visibleRows.length === 0 ? (
          <ModuleEmptyState
            shortTitle={shortTitle}
            canAdd={canAdd}
            colSpan={visibleColumns.length + (onToggleSelectAll ? 3 : 2) + (reorderable ? 1 : 0)}
            onAdd={onAdd}
            module={module}
          />
        ) : (
          <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
            {shouldVirtualize ? (
              <>
                {(() => {
                  const virtualRows = rowVirtualizer.getVirtualItems();
                  const totalHeight = rowVirtualizer.getTotalSize();
                  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
                  const paddingBottom = virtualRows.length > 0 ? totalHeight - virtualRows[virtualRows.length - 1].end : 0;
                  return (
                    <>
                      {paddingTop > 0 && (
                        <tr><td style={{ height: paddingTop, padding: 0, border: "none" }} /></tr>
                      )}
                      {virtualRows.map((virtualRow) => {
                        const row = visibleRows[virtualRow.index];
                        return (
                          <SortableRow
                            key={row.id}
                            row={row}
                            index={virtualRow.index}
                            module={module}
                            safePage={safePage}
                            visibleColumns={visibleColumns}
                            reorderable={reorderable}
                            onReorder={onReorder}
                            pendingDeleteId={pendingDeleteId}
                            selectedIds={selectedIds}
                            onToggleSelect={onToggleSelect}
                            onToggleSelectAll={onToggleSelectAll}
                            canEdit={canEdit}
                            canDelete={canDelete}
                            onViewRow={onViewRow}
                            onEditRow={onEditRow}
                            onReopenRow={onReopenRow}
                            onDeleteRow={onDeleteRow}
                            onInlineUpdate={onInlineUpdate}
                            statusOptions={statusOptions}
                            priorityOptions={priorityOptions}
                          />
                        );
                      })}
                      {paddingBottom > 0 && (
                        <tr><td style={{ height: paddingBottom, padding: 0, border: "none" }} /></tr>
                      )}
                    </>
                  );
                })()}
              </>
            ) : (
              visibleRows.map((row, index) => {
                const rowDateKey = getRowDateKey(row);
                return (
                <SortableRow
                  key={row.id}
                  row={row}
                  index={index}
                  module={module}
                  safePage={safePage}
                  visibleColumns={visibleColumns}
                  reorderable={reorderable}
                  onReorder={onReorder}
                  pendingDeleteId={pendingDeleteId}
                  selectedIds={selectedIds}
                  onToggleSelect={onToggleSelect}
                  onToggleSelectAll={onToggleSelectAll}
                  canEdit={canEdit}
                  canDelete={canDelete}
                  onViewRow={onViewRow}
                  onEditRow={onEditRow}
                  onReopenRow={onReopenRow}
                  onDeleteRow={onDeleteRow}
                  onInlineUpdate={onInlineUpdate}
                  statusOptions={statusOptions}
                  priorityOptions={priorityOptions}
                  isDateGroupHovered={Boolean(rowDateKey && hoveredDateKey === rowDateKey)}
                  onRowMouseEnter={rowDateKey ? () => setHoveredDateKey(rowDateKey) : undefined}
                  onRowMouseLeave={rowDateKey ? () => setHoveredDateKey((curr) => (curr === rowDateKey ? null : curr)) : undefined}
                />
                );
              })
            )}
          </SortableContext>
        )}
      </tbody>
    </table>
  );

  return (
    <div
      ref={parentRef}
      className={`max-w-full overflow-x-auto px-3 sm:px-6 pb-32 pt-2${shouldVirtualize ? " max-h-[calc(100vh-220px)] overflow-y-auto" : ""}`}
    >
      {/* Bulk action toolbar */}
      {hasSelection && (
        <div className="mb-3 flex flex-wrap items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50/80 px-4 py-2 animate-in fade-in duration-100 shadow-2xs">
          <span className="text-xs font-semibold text-blue-800">
            {selectedIds.size} selected
          </span>
          <div className="h-4 w-px bg-blue-200" />

          {/* Bulk Push to Jira */}
          {module === "bugs" && unpushedBugs.length > 0 && (
            <button
              type="button"
              onClick={() => setBulkJiraModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-sm bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-semibold transition shadow-2xs cursor-pointer"
            >
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-xs bg-white">
                <ProviderLogo kind="jira" size={12} />
              </span>
              <span>Push to Jira ({unpushedBugs.length})</span>
            </button>
          )}

          {/* Bulk Sync Jira Status */}
          {module === "bugs" && pushedBugs.length > 0 && (
            <button
              type="button"
              onClick={handleBulkSyncJira}
              disabled={bulkJiraSyncing}
              className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 px-3 py-1.5 text-xs font-semibold transition shadow-2xs cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise size={13} weight="bold" className={cn(bulkJiraSyncing && "animate-spin text-emerald-600")} />
              <span>Sync Jira Status ({pushedBugs.length})</span>
            </button>
          )}

          {canEdit && statusOptions && statusOptions.length > 0 && onBulkStatusChange && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-blue-900 font-medium">Status:</span>
              <CustomSelect
                value=""
                placeholder="Change status..."
                onChange={(val) => {
                  if (val) onBulkStatusChange(val);
                }}
                options={statusOptions}
                className="h-7 w-auto min-w-[140px] rounded-sm border-blue-200 px-2.5 py-1 text-xs font-semibold text-gray-700"
              />
            </div>
          )}
          {canEdit && assigneeOptions && assigneeOptions.length > 0 && onBulkAssign && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-blue-900 font-medium">Assign:</span>
              <CustomSelect
                value=""
                placeholder="Assign to..."
                onChange={(val) => {
                  if (val) onBulkAssign(val);
                }}
                options={assigneeOptions}
                className="h-7 w-auto min-w-[130px] rounded-sm border-blue-200 px-2.5 py-1 text-xs font-semibold text-gray-700"
              />
            </div>
          )}
          {canDelete && onBulkDelete && (
            <button
              type="button"
              onClick={onBulkDelete}
              className="inline-flex items-center gap-1.5 rounded-sm border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 cursor-pointer shadow-2xs"
            >
              <Trash size={13} weight="bold" />
              Delete
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSelectAll}
            className="ml-auto text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            Clear selection
          </button>
        </div>
      )}

      {reorderable && onReorder ? (
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          {tableContent}
          <DragOverlay dropAnimation={{
            duration: 250,
            easing: "cubic-bezier(0.25, 1, 0.5, 1)",
          }}>
            {activeRow ? (
              <table className="w-full min-w-[980px] border-collapse table-auto">
                <tbody>
                  <SortableRow
                    row={activeRow}
                    index={activeIndex}
                    module={module}
                    safePage={safePage}
                    visibleColumns={visibleColumns}
                    reorderable={reorderable}
                    onReorder={onReorder}
                    pendingDeleteId={null}
                    selectedIds={selectedIds}
                    onToggleSelect={onToggleSelect}
                    onToggleSelectAll={onToggleSelectAll}
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onViewRow={() => {}}
                    onEditRow={() => {}}
                    onReopenRow={() => {}}
                    onDeleteRow={() => {}}
                    onInlineUpdate={undefined}
                    statusOptions={statusOptions}
                    priorityOptions={priorityOptions}
                    isDragOverlay
                  />
                </tbody>
              </table>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : (
        tableContent
      )}

      <ModulePagination
        page={safePage}
        totalPages={totalPages}
        totalItems={totalItems}
        pageSize={PAGE_SIZE}
        onPrev={onPrevPage}
        onNext={onNextPage}
        onGoToPage={onGoToPage}
      />

      {bulkJiraModalOpen && (
        <PushToJiraModal
          isOpen={bulkJiraModalOpen}
          onClose={() => setBulkJiraModalOpen(false)}
          defaultModule={String(unpushedBugs[0]?.module || "")}
          defaultProject={String(unpushedBugs[0]?.project || "")}
          submitting={bulkJiraPushing}
          hideSaveWithoutPush={true}
          onConfirmPush={handleConfirmBulkPush}
        />
      )}
    </div>
  );
}
