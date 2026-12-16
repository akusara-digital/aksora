"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { ModuleKey } from "@/lib/modules";
import { toast } from "@/components/ui/toast";
import type { TableRow } from "@/components/module/module-workspace-table-row";

export function useWorkspaceRowHandlers({
  module,
  rows,
  localRows,
  router,
  setLocalRows,
  setLocalKanbanRows,
}: {
  module: ModuleKey;
  rows: TableRow[];
  localRows: TableRow[];
  router: { refresh: () => void };
  setLocalRows: Dispatch<SetStateAction<TableRow[]>>;
  setLocalKanbanRows: Dispatch<SetStateAction<TableRow[]>>;
}) {
  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());

  // Clear selection when rows change
  useEffect(() => {
    queueMicrotask(() => setSelectedIds(new Set()));
  }, [rows]);

  const handleToggleSelect = useCallback((id: string | number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (prev.size === localRows.length) return new Set();
      return new Set(localRows.map((row) => row.id));
    });
  }, [localRows]);

  const handleBulkDelete = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    try {
      const idsParam = ids.join(",");
      const res = await fetch(`/api/items/${module}?ids=${encodeURIComponent(idsParam)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast(`${ids.length} item(s) deleted`, "success");
        setSelectedIds(new Set());
        router.refresh();
      } else {
        toast("Failed to delete items", "error");
      }
    } catch {
      toast("Failed to delete items", "error");
    }
  }, [selectedIds, module, router]);

  const handleBulkStatusChange = useCallback(async (status: string) => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    setLocalRows((prev) => prev.map((row) => ids.includes(row.id) ? { ...row, status } : row));
    setLocalKanbanRows((prev) => prev.map((row) => ids.includes(String(row.id)) || ids.includes(row.id) ? { ...row, status } : row));
    try {
      const res = await fetch(`/api/items/${module}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, status }),
      });
      if (res.ok) {
        toast(`${ids.length} item(s) updated`, "success");
        setSelectedIds(new Set());
        router.refresh();
      } else {
        toast("Failed to update status", "error");
        router.refresh();
      }
    } catch {
      toast("Failed to update status", "error");
      router.refresh();
    }
  }, [selectedIds, module, router, setLocalRows, setLocalKanbanRows]);

  const handleBulkAssign = useCallback(async (assignee: string) => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    setLocalRows((prev) => prev.map((row) => ids.includes(row.id) ? { ...row, assignee } : row));
    setLocalKanbanRows((prev) => prev.map((row) => ids.includes(String(row.id)) || ids.includes(row.id) ? { ...row, assignee } : row));
    try {
      const res = await fetch(`/api/items/${module}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, field: "assignee", value: assignee }),
      });
      if (res.ok) {
        toast(`${ids.length} item(s) assigned`, "success");
        setSelectedIds(new Set());
        router.refresh();
      } else {
        toast("Failed to assign items", "error");
        router.refresh();
      }
    } catch {
      toast("Failed to assign items", "error");
      router.refresh();
    }
  }, [selectedIds, module, router, setLocalRows, setLocalKanbanRows]);

  // Inline cell update (status, priority, etc.) — optimistic with instant rollback (no full RSC reload)
  const handleInlineUpdate = useCallback(async (rowId: string | number, field: string, value: string) => {
    let prevRowValue: unknown = undefined;
    let prevKanbanValue: unknown = undefined;
    let hadRow = false;
    let hadKanban = false;

    setLocalRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        hadRow = true;
        prevRowValue = row[field];
        return { ...row, [field]: value };
      }),
    );
    setLocalKanbanRows((prev) =>
      prev.map((row) => {
        if (String(row.id) !== String(rowId)) return row;
        hadKanban = true;
        prevKanbanValue = row[field];
        return { ...row, [field]: value };
      }),
    );

    const rollback = () => {
      if (hadRow) {
        setLocalRows((prev) =>
          prev.map((row) => (row.id === rowId ? { ...row, [field]: prevRowValue } : row)),
        );
      }
      if (hadKanban) {
        setLocalKanbanRows((prev) =>
          prev.map((row) => (String(row.id) === String(rowId) ? { ...row, [field]: prevKanbanValue } : row)),
        );
      }
    };

    try {
      const res = await fetch(`/api/items/${module}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rowId, [field]: value }),
      });
      if (!res.ok) {
        rollback();
        toast("Failed to update", "error");
      } else {
        toast("Updated", "success");
      }
    } catch {
      rollback();
      toast("Failed to update", "error");
    }
  }, [module, setLocalRows, setLocalKanbanRows]);

  // Drag-to-reorder handler
  const handleReorder = useCallback(async (rowId: string | number, newIndex: number) => {
    let reorderItems: { id: number | string; sortOrder: number }[] = [];
    setLocalRows((prev) => {
      const oldIndex = prev.findIndex((r) => r.id === rowId);
      if (oldIndex < 0 || oldIndex === newIndex) return prev;
      const next = [...prev];
      const [moved] = next.splice(oldIndex, 1);
      next.splice(newIndex, 0, moved);
      // Recompute sortOrder for affected range
      const start = Math.min(oldIndex, newIndex);
      const end = Math.max(oldIndex, newIndex);
      reorderItems = next.slice(start, end + 1).map((row, i) => ({
        id: row.id,
        sortOrder: start + i + 1,
      }));
      return next;
    });
    // Persist and sync
    if (reorderItems.length > 0) {
      // Optimistic update kanban rows too
      setLocalKanbanRows((prev) =>
        prev.map((row) => {
          const match = reorderItems.find((item) => String(item.id) === String(row.id));
          return match ? { ...row, sortOrder: match.sortOrder } : row;
        })
      );
      try {
        const res = await fetch(`/api/items/${module}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reorder: reorderItems }),
        });
        if (res.ok) {
          router.refresh();
        }
      } catch {
        router.refresh();
      }
    }
  }, [module, router, setLocalRows, setLocalKanbanRows]);

  return {
    selectedIds,
    handleToggleSelect,
    handleToggleSelectAll,
    handleBulkDelete,
    handleBulkStatusChange,
    handleBulkAssign,
    handleInlineUpdate,
    handleReorder,
  };
}

export function useColumnVisibility(module: ModuleKey, defaultColumnKeys: string[]) {
  const [visibleColumnKeys, setVisibleColumnKeys] = useState<string[]>(defaultColumnKeys);
  const [columnKeysHydrated, setColumnKeysHydrated] = useState(false);

  // Hydrate from localStorage after mount (avoids SSR mismatch)
  useEffect(() => {
    if (columnKeysHydrated) return;
    const saved = window.localStorage.getItem(`qa-columns:${module}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          const validParsed = parsed.filter((k) => typeof k === "string");
          const missingDefaults = defaultColumnKeys.filter((k) => !validParsed.includes(k));
          const merged = missingDefaults.length > 0 ? [...validParsed, ...missingDefaults] : validParsed;
          if (module === "bugs" && !merged.includes("externalTicket")) {
            merged.push("externalTicket");
          }
          queueMicrotask(() => setVisibleColumnKeys(merged));
        }
      } catch { /* ignore */ }
    }
    queueMicrotask(() => setColumnKeysHydrated(true));
  }, [module, columnKeysHydrated, defaultColumnKeys]);

  useEffect(() => {
    if (typeof window !== "undefined" && columnKeysHydrated) {
      window.localStorage.setItem(`qa-columns:${module}`, JSON.stringify(visibleColumnKeys));
    }
  }, [visibleColumnKeys, module, columnKeysHydrated]);

  const handleToggleColumn = useCallback((key: string) => {
    setVisibleColumnKeys((prev) => {
      if (prev.includes(key)) {
        if (prev.length <= 2) return prev; // Keep at least 2 columns
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  }, []);

  const handleResetColumns = useCallback(() => {
    setVisibleColumnKeys(defaultColumnKeys);
  }, [defaultColumnKeys]);

  return {
    visibleColumnKeys,
    handleToggleColumn,
    handleResetColumns,
  };
}
