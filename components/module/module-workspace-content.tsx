"use client";

import { useCallback, useEffect, useState, useTransition, useRef, useMemo, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ModuleConfig, type ModuleKey, moduleConfigs } from "@/lib/modules";
import { toast } from "@/components/ui/toast";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { type Attachment } from "@/components/shared/attachment-uploader";
import { getFieldIcons, getModuleWorkspaceCrumbs, getModuleWorkspacePermissions, getPreferredColumnOrder } from "@/components/module/module-workspace-utils";
import { useModuleWorkspaceActions } from "@/components/module/use-module-workspace-actions";
import { ModuleWorkspaceShell } from "@/components/module/module-workspace-shell";
import { ImportErrorsModal } from "@/components/shared/import-errors-modal";
import { buildWorkspaceUrl, withUpdatedWorkspaceParams } from "@/components/module/module-workspace-url";
import { useDetailViewUrl } from "@/hooks/use-detail-view-url";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { getUserRoleOptions } from "@/lib/roles";
import { UI_FLAGS } from "@/lib/ui-feature-flags";
import { getLatestVersion, getNextVersion, applyWorkLogsDateRowSpan } from "@/components/module/module-workspace-content-helpers";
import { useWorkspaceRowHandlers, useColumnVisibility } from "@/components/module/module-workspace-content-handlers";
import type { TableRow } from "@/components/module/module-workspace-table-row";
import type { FilterValue } from "@/components/module/module-filter-bar";
import { MODULE_FILTER_KEYS } from "@/lib/module-filters";
import { saveFormDraft } from "@/lib/form-draft-cache";



export type ModuleWorkspaceProps = {
  module: ModuleKey;
  rows: TableRow[];
  kanbanRows?: TableRow[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  relatedOptions?: Record<string, Array<{ label: string; value: string }>>;
  initialFormValues?: Record<string, string>;
  hiddenFields?: string[];
  user?: { role?: string; company?: string | null; name?: string | null } | null;
  topContent?: ReactNode;
  versionSequenceDefaultValue?: string;
  viewId?: string | null;
};

export function ModuleWorkspace({
  module,
  rows,
  kanbanRows = rows,
  currentPage,
  totalPages,
  totalItems,
  relatedOptions = {},
  initialFormValues = {},
  hiddenFields = [],
  user = null,
  topContent = null,
  versionSequenceDefaultValue = "",
  viewId = null,
}: ModuleWorkspaceProps) {
  const config = moduleConfigs[module];
  const resolvedConfig = useMemo(() => {
    if (module !== "users") return config;
    const userRoleField = config.fields.find((field) => field.name === "role");
    if (!userRoleField || !("options" in userRoleField)) return config;
    return {
      ...config,
      fields: config.fields.map((field) =>
        field.name === "role" && "options" in field
          ? { ...field, options: getUserRoleOptions(String(user?.company ?? "")) }
          : field,
      ),
    };
  }, [config, module, user?.company]);
  const nextRouter = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentSearch = useMemo(() => searchParams.toString(), [searchParams]);
  const router = useMemo(() => ({
    refresh: () => {
      const url = currentSearch ? `${pathname}?${currentSearch}` : pathname;
      nextRouter.replace(url);
      nextRouter.refresh();
    },
  }), [nextRouter, pathname, currentSearch]);
  const [pending, startTransition] = useTransition();
  const [localRows, setLocalRows] = useState(rows);
  const [localKanbanRows, setLocalKanbanRows] = useState(kanbanRows);
  const [showForm, setShowForm] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const viewHydratedRef = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(`aksora-view-${module}`);
      if (saved === "table" || saved === "kanban") {
        setViewMode(saved);
      }
    } catch {
      // ignore storage errors
    }
    viewHydratedRef.current = true;
  }, [module]);

  useEffect(() => {
    if (!viewHydratedRef.current) return;
    try {
      window.localStorage.setItem(`aksora-view-${module}`, viewMode);
    } catch {
      // ignore storage errors
    }
  }, [module, viewMode]);
  const [editingRow, setEditingRow] = useState<TableRow | null>(null);
  const [deleteId, setDeleteId] = useState<string | number | null>(null);
  const [duplicates, setDuplicates] = useState<{ id: number; code: string; title: string; status: string }[]>([]);
  const [lastSprint, setLastSprint] = useState<string | null>(null);
  const [sprintDuplicate, setSprintDuplicate] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dateWarnings, setDateWarnings] = useState<Record<string, "past" | "future">>({});
  const [reopenId, setReopenId] = useState<number | null>(null);
  const [reopenReason, setReopenReason] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [viewingRow, setViewingRow] = useState<TableRow | null>(null);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [openSelectField, setOpenSelectField] = useState<string | null>(null);
  const [selectValues, setSelectValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [importErrors, setImportErrors] = useState<{ row: number; message: string }[] | null>(null);
  const [search, setSearch] = useState(
    () => searchParams.get("q") ?? "",
  );
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Undo delete
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | number | null>(null);

  // Row handlers (bulk select, inline update, reorder)
  const {
    selectedIds,
    handleToggleSelect,
    handleToggleSelectAll,
    handleBulkDelete,
    handleBulkStatusChange,
    handleBulkAssign,
    handleInlineUpdate,
    handleReorder,
  } = useWorkspaceRowHandlers({
    module,
    rows,
    localRows,
    router,
    setLocalRows,
    setLocalKanbanRows,
  });

  const { canAdd, canEdit, canDelete, isViewer } = useMemo(
    () => getModuleWorkspacePermissions(String(user?.role || "qa")),
    [user?.role],
  );
  const assigneeLocked = module === "assignees";
  const effectiveCanAdd = canAdd && !assigneeLocked;
  const effectiveCanEdit = canEdit && !assigneeLocked;
  const effectiveCanDelete = canDelete && !assigneeLocked;

  useEffect(() => {
    setLocalRows(rows);
    setViewingRow((current) => {
      if (!current) return null;
      const updated = rows.find((r) => String(r.id) === String(current.id));
      return updated ?? current;
    });
  }, [rows]);

  useEffect(() => {
    setLocalKanbanRows(kanbanRows);
  }, [kanbanRows]);

  // URL synchronization for shareable detail links
  const handleOpenRow = useCallback((row: TableRow) => { setViewingRow(row); }, []);
  const handleCloseRow = useCallback(() => { setViewingRow(null); }, []);
  const handleNotFound = useCallback(() => { toast("The requested item was not found", "error"); }, []);
  const handleAccessDenied = useCallback(() => { toast("You don't have permission to view this item", "error"); }, []);
  const handleTabChange = useCallback((tab: string | null) => { setActiveTab(tab); }, []);

  useDetailViewUrl({ module, viewingRow, initialViewId: viewId, localRows, onOpenRow: handleOpenRow, onCloseRow: handleCloseRow, onNotFound: handleNotFound, onAccessDenied: handleAccessDenied, activeTab, onTabChange: handleTabChange });

  const urlViewParam = searchParams.get("view");
  const prevUrlViewRef = useRef<string | null>(urlViewParam);
  useEffect(() => {
    const prev = prevUrlViewRef.current;
    prevUrlViewRef.current = urlViewParam;
    if (prev && !urlViewParam && viewingRow) {
      setViewingRow(null);
    }
  }, [urlViewParam, viewingRow]);

  // Reset page when search/filter changes
  const statusOptions = useMemo(() => {
    const f = resolvedConfig.fields.find((f) => f.name === "status" || f.name === "result");
    return f && "options" in f ? f.options : [];
  }, [resolvedConfig.fields]);
  const hasKanban = statusOptions.length > 0 && (module === "tasks" || module === "bugs" || module === "test-cases" || module === "sprints");

  const priorityOptions = useMemo(() => {
    const f = resolvedConfig.fields.find((f) => f.name === "priority");
    return f && "options" in f ? f.options : [];
  }, [resolvedConfig.fields]);
  const severityOptions = useMemo(() => {
    const f = resolvedConfig.fields.find((f) => f.name === "severity");
    return f && "options" in f ? f.options : [];
  }, [resolvedConfig.fields]);

  const assigneeOptions = useMemo(() => {
    const raw =
      relatedOptions.assignee ||
      relatedOptions.suggestedDev ||
      relatedOptions.developer ||
      relatedOptions.tester ||
      [];
    const seen = new Set<string>();
    return raw.filter((opt) => {
      if (seen.has(opt.value)) return false;
      seen.add(opt.value);
      return true;
    });
  }, [relatedOptions]);

  const sprintOptions = useMemo(() => {
    if (!["tasks", "test-plans", "bugs"].includes(module)) return [];
    const set = new Set<string>();
    localRows.forEach((r) => {
      const s = String(r.sprint ?? "").trim();
      if (s) set.add(s);
    });
    const activeSprint = searchParams.get("sprint")?.trim();
    if (activeSprint) set.add(activeSprint);
    return Array.from(set).sort().map((s) => ({ value: s, label: s }));
  }, [localRows, module, searchParams]);

  const environmentOptions = useMemo(() => {
    const f = resolvedConfig.fields.find((f) => f.name === "environment");
    return f && "options" in f && Array.isArray(f.options) ? f.options : [];
  }, [resolvedConfig.fields]);

  const roleOptions = useMemo(() => {
    if (module !== "users") return [];
    const f = resolvedConfig.fields.find((f) => f.name === "role");
    return f && "options" in f && Array.isArray(f.options) ? f.options : [];
  }, [module, resolvedConfig.fields]);

  // Build appropriate filter options tailored per module
  const filterOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string; options: Array<{ value: string; label: string }> }> = [];

    // 1. Project filter (foundational entity across Aksora)
    const projectOpts = relatedOptions.project || [];
    if (projectOpts.length > 0) {
      opts.push({ key: "project", label: "Project", options: projectOpts });
    }

    // 2. Test Plan filter for test suites
    if (module === "test-suites" && relatedOptions.testPlanId && relatedOptions.testPlanId.length > 0) {
      opts.push({
        key: "testPlanLabel",
        label: "Test Plan",
        options: relatedOptions.testPlanId.map((p) => ({ value: p.label, label: p.label })),
      });
    }

    // 3. Status or Result filter
    const statusField = resolvedConfig.fields.find((f) => f.name === "status" || f.name === "result");
    if (statusField && "options" in statusField && statusField.options && statusField.options.length > 0) {
      opts.push({
        key: statusField.name,
        label: statusField.name === "result" ? "Result" : "Status",
        options: statusField.options,
      });
    }

    // 4. Severity (for bugs)
    if (module === "bugs" && severityOptions.length > 0) {
      opts.push({ key: "severity", label: "Severity", options: severityOptions });
    }

    // 5. Priority (for tasks, bugs, test cases)
    if (priorityOptions.length > 0) {
      opts.push({ key: "priority", label: "Priority", options: priorityOptions });
    }

    // 6. Environment (for deployments, test-sessions)
    if (environmentOptions.length > 0) {
      opts.push({ key: "environment", label: "Environment", options: environmentOptions });
    }

    // 7. Assignee / Developer / Tester
    if (assigneeOptions.length > 0 && ["tasks", "bugs", "work-logs", "deployments", "test-sessions", "test-plans", "test-suites"].includes(module)) {
      const label = module === "deployments" ? "Developer" : module === "test-sessions" ? "Tester" : "Assignee";
      opts.push({ key: "assignee", label, options: assigneeOptions });
    }

    // 8. Category (for work-logs)
    if (module === "work-logs") {
      const catField = resolvedConfig.fields.find((f) => f.name === "category");
      if (catField && "options" in catField && catField.options && catField.options.length > 0) {
        opts.push({ key: "category", label: "Category", options: catField.options });
      }
    }

    // 9. Sprint (for tasks, test-plans, bugs)
    if (sprintOptions.length > 0) {
      opts.push({ key: "sprint", label: "Sprint", options: sprintOptions });
    }

    // 10. Role (for users)
    if (roleOptions.length > 0) {
      opts.push({ key: "role", label: "Role", options: roleOptions });
    }

    // 11. Date filter for date-bearing modules (tasks, work-logs, deployments, meeting-notes, test-sessions, test-plans, sprints)
    if (["tasks", "work-logs", "deployments", "meeting-notes", "test-sessions", "test-plans", "sprints"].includes(module)) {
      opts.push({
        key: "datePreset",
        label: "Date",
        options: [
          { value: "today", label: "Today" },
          { value: "yesterday", label: "Yesterday" },
          { value: "this-week", label: "This Week" },
          { value: "this-month", label: "This Month" },
          { value: "last-30", label: "Past 30 Days" },
        ],
      });
    }

    return opts;
  }, [
    relatedOptions.project,
    relatedOptions.testPlanId,
    module,
    resolvedConfig.fields,
    severityOptions,
    priorityOptions,
    environmentOptions,
    assigneeOptions,
    sprintOptions,
    roleOptions,
  ]);

  // Active filters synced with URL searchParams so server pagination & counts stay accurate
  const activeFilters = useMemo<FilterValue[]>(() => {
    if (searchParams.get("action") === "new") return [];
    const list: FilterValue[] = [];
    for (const key of MODULE_FILTER_KEYS) {
      const value = searchParams.get(key)?.trim();
      if (!value) continue;
      const filterDef = filterOptions.find((f) => f.key === key);
      const opt = filterDef?.options.find((o) => o.value.toLowerCase() === value.toLowerCase());
      list.push({ key, value: opt?.value ?? value, label: opt?.label ?? value });
    }
    return list;
  }, [searchParams, filterOptions]);

  const fieldIcons = useMemo(() => getFieldIcons(), []);

  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => { setSearch(searchParams.get("q") ?? ""); }, [searchParams]);

  const replaceWorkspaceUrl = useCallback((params: URLSearchParams) => {
    nextRouter.replace(buildWorkspaceUrl(pathname, params));
  }, [nextRouter, pathname]);

  const handleFilterChange = useCallback((nextFilters: FilterValue[]) => {
    const params = withUpdatedWorkspaceParams(currentSearch, (p) => {
      for (const key of MODULE_FILTER_KEYS) {
        p.delete(key);
      }
      for (const f of nextFilters) {
        const trimmed = f.value.trim();
        if (trimmed) {
          p.set(f.key, trimmed);
        }
      }
      p.delete("page");
    });
    replaceWorkspaceUrl(params);
  }, [currentSearch, replaceWorkspaceUrl]);

  const handleSearchChange = (value: string) => {
    setSearch(value);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      const params = withUpdatedWorkspaceParams(currentSearch, (p) => {
        if (value.trim()) { p.set("q", value.trim()); } else { p.delete("q"); }
        p.delete("page");
      });
      replaceWorkspaceUrl(params);
    }, 400);
  };

  useEffect(() => { return () => { if (searchTimerRef.current) clearTimeout(searchTimerRef.current); }; }, []);

  // Go to specific page
  const handleGoToPage = useCallback((targetPage: number) => {
    replaceWorkspaceUrl(withUpdatedWorkspaceParams(currentSearch, (p) => { p.set("page", String(targetPage)); }));
  }, [currentSearch, replaceWorkspaceUrl]);

  // All modules support manual reordering except work-logs which is strictly chronological
  const reorderable = module !== "work-logs";

  const filterRow = useCallback(
    (row: TableRow, f: { key: string; value: string; label: string }) => {
      if (f.key === "datePreset") {
        const rawDate = String(row.startDate || row.date || row.createdAt || "");
        if (!rawDate) return false;
        const rowDateStr = rawDate.slice(0, 10);
        const now = new Date();
        const todayStr = now.toISOString().slice(0, 10);
        if (f.value === "today") return rowDateStr === todayStr;
        if (f.value === "yesterday") {
          const y = new Date(now);
          y.setDate(y.getDate() - 1);
          return rowDateStr === y.toISOString().slice(0, 10);
        }
        if (f.value === "this-week") {
          const day = (now.getDay() + 6) % 7;
          const monday = new Date(now);
          monday.setDate(monday.getDate() - day);
          const mondayStr = monday.toISOString().slice(0, 10);
          const sunday = new Date(monday);
          sunday.setDate(sunday.getDate() + 6);
          const sundayStr = sunday.toISOString().slice(0, 10);
          return rowDateStr >= mondayStr && rowDateStr <= sundayStr;
        }
        if (f.value === "this-month") return rowDateStr.slice(0, 7) === todayStr.slice(0, 7);
        if (f.value === "last-30") {
          const past30 = new Date(now);
          past30.setDate(past30.getDate() - 30);
          return rowDateStr >= past30.toISOString().slice(0, 10) && rowDateStr <= todayStr;
        }
        return true;
      }
      if (f.key === "assignee") {
        const val = String(
          row.assignee ??
          row.assigneeDev ??
          row.suggestedDev ??
          row.developer ??
          row.tester ??
          ""
        ).toLowerCase();
        return val === f.value.toLowerCase();
      }
      return String(row[f.key] ?? "").toLowerCase() === f.value.toLowerCase();
    },
    [],
  );

  const filteredKanbanRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return localKanbanRows.filter((row) => {
      if (activeFilters.length > 0 && !activeFilters.every((f) => filterRow(row, f))) {
        return false;
      }
      if (q) {
        const haystack = [row.title, row.project, row.module, row.assignee, row.suggestedDev, row.status, row.priority, row.severity]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [localKanbanRows, activeFilters, filterRow, search]);

  const visibleRows = useMemo(() => {
    const result = localRows;

    if (module === "tasks") {
      const isCustomSort = Boolean(searchParams.get("sortBy") && searchParams.get("sortBy") !== "date" && searchParams.get("sortBy") !== "startDate");
      if (isCustomSort) {
        return result.map((row) => ({ ...row, dateRowSpan: 1 }));
      }

      const groupedDate = new Map<string, { start: number; count: number }>();
      result.forEach((row, index) => {
        const rawDate = String(row.startDate || row.date || "");
        const endKey = row.endDate ? String(row.endDate).slice(0, 10) : "";
        const key = rawDate
          ? endKey && endKey !== rawDate.slice(0, 10)
            ? `${rawDate.slice(0, 10)}_${endKey}`
            : rawDate.slice(0, 10)
          : "no-date";
        const current = groupedDate.get(key);
        if (!current) groupedDate.set(key, { start: index, count: 1 });
        else current.count += 1;
      });

      return result.map((row, index) => {
        const rawDate = String(row.startDate || row.date || "");
        const endKey = row.endDate ? String(row.endDate).slice(0, 10) : "";
        const key = rawDate
          ? endKey && endKey !== rawDate.slice(0, 10)
            ? `${rawDate.slice(0, 10)}_${endKey}`
            : rawDate.slice(0, 10)
          : "no-date";
        const group = groupedDate.get(key);
        return {
          ...row,
          dateRowSpan: group && group.start === index ? group.count : 0,
        };
      });
    }

    if (module === "work-logs") {
      const sortBy = searchParams.get("sortBy");
      const sortDir = searchParams.get("sortDir");
      const isCustomSort = Boolean(sortBy && sortBy !== "date");
      return applyWorkLogsDateRowSpan(result, isCustomSort, sortDir);
    }

    return result;
  }, [localRows, module, searchParams]);
  const preferredColumnOrder = useMemo(() => getPreferredColumnOrder(module), [module]);
  const defaultVisibleColumns = useMemo(
    () =>
      config.columns
        .filter((column) => preferredColumnOrder.includes(column.key))
        .sort((a, b) => preferredColumnOrder.indexOf(a.key) - preferredColumnOrder.indexOf(b.key)),
    [config.columns, preferredColumnOrder],
  );
  const defaultColumns = useMemo(
    () => (defaultVisibleColumns.length > 0 ? defaultVisibleColumns : config.columns.slice(0, Math.min(6, config.columns.length))),
    [defaultVisibleColumns, config.columns],
  );
  const defaultColumnKeys = useMemo(() => defaultColumns.map((c) => c.key), [defaultColumns]);

  const {
    visibleColumnKeys,
    handleToggleColumn,
    handleResetColumns,
  } = useColumnVisibility(module, defaultColumnKeys);

  const visibleColumns = useMemo(() => {
    const isAdminUser = user?.role === "admin" || user?.role === "superadmin";
    const filtered = config.columns.filter((col) => {
      if (!visibleColumnKeys.includes(col.key)) return false;
      if (module === "work-logs" && col.key === "assignee" && !isAdminUser && !UI_FLAGS.WORK_LOG_PERSON_COLUMN_FOR_NON_ADMIN) {
        return false;
      }
      return true;
    });
    return filtered.sort((a, b) => {
      const idxA = preferredColumnOrder.indexOf(a.key);
      const idxB = preferredColumnOrder.indexOf(b.key);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return 0;
    });
  }, [config.columns, visibleColumnKeys, preferredColumnOrder, module, user?.role]);
  const versionSequenceField = resolvedConfig.fields.find((field) => field.helperKind === "version-sequence");
  const versionSequenceDefault = useMemo(() => getNextVersion(getLatestVersion(localRows)), [localRows]);
  const versionSequenceLabel =
    versionSequenceField && versionSequenceField.name
      ? String(editingRow?.[versionSequenceField.name] ?? localRows[0]?.[versionSequenceField.name] ?? "").trim()
      : "";
  const crumbs = useMemo(() => getModuleWorkspaceCrumbs(module, config.title), [config.title, module]);

  const goToPage = useCallback((nextPage: number) => {
    replaceWorkspaceUrl(withUpdatedWorkspaceParams(currentSearch, (p) => { p.set("page", String(nextPage)); }));
  }, [currentSearch, replaceWorkspaceUrl]);

  const contextualInitialValues = useMemo(() => {
    const values = { ...initialFormValues };
    const projectFilter = activeFilters.find((f) => f.key === "project")?.value;
    const sprintFilter = activeFilters.find((f) => f.key === "sprint")?.value;
    if (projectFilter && !values.project) {
      values.project = String(projectFilter);
    }
    if (sprintFilter && !values.sprint) {
      values.sprint = String(sprintFilter);
    }
    if (user?.name?.trim() && !values.assignee) {
      values.assignee = user.name.trim();
    }
    if (module === "tasks" && !values.category) {
      values.category = "Feature";
    }
    return values;
  }, [initialFormValues, activeFilters, user, module]);

  // Memoized: large object passed to useModuleWorkspaceActions, avoids recreation every render
  const actionArgs = useMemo(() => ({
    module, configFields: resolvedConfig.fields, rows: localRows, initialFormValues: contextualInitialValues, router, toast,
    startTransition, showForm, editingRow, deleteId, pendingDeleteId, undoTimerRef, formDirty,
    openSelectField, setSelectValues, setRefreshing, setRows: setLocalRows, setShowForm,
    setEditingRow, setViewingRow, setFieldErrors, setDuplicates, setSprintDuplicate, setLastSprint,
    setAttachments, setDateWarnings, setFormDirty, setOpenSelectField, setPendingDeleteId,
    setDeleteId, setKanbanRows: setLocalKanbanRows, setImportErrors,
  }), [module, resolvedConfig.fields, localRows, contextualInitialValues, router, showForm, editingRow, deleteId, pendingDeleteId, formDirty, openSelectField]) satisfies Parameters<typeof useModuleWorkspaceActions>[0];

  const {
    refreshPage,
    openFormEditor,
    closeFormEditor,
    handleFormSubmit,
    onImport,
    onUpdateStatus,
    onBatchReorder,
    performSingleDelete,
    checkDuplicates,
    checkSprintDuplicate,
  } = useModuleWorkspaceActions(actionArgs);

  // Keyboard shortcuts
  useKeyboardShortcuts(
    useMemo(() => [
      { key: "n", description: "New item", action: () => { if (effectiveCanAdd && !showForm) openFormEditor(); } },
      { key: "Escape", description: "Close form/modal", action: () => { if (showForm) closeFormEditor(); else if (viewingRow) { setViewingRow(null); setActiveTab(null); } } },
      { key: "ArrowLeft", description: "Previous page", action: () => { if (safePage > 1) goToPage(safePage - 1); } },
      { key: "ArrowRight", description: "Next page", action: () => { if (safePage < totalPages) goToPage(safePage + 1); } },
    ], [closeFormEditor, effectiveCanAdd, goToPage, openFormEditor, showForm, viewingRow, safePage, totalPages]),
    !showForm || true,
  );

  const handleToggleForm = useCallback(() => {
    if (showForm) closeFormEditor();
    else openFormEditor();
  }, [showForm, closeFormEditor, openFormEditor]);

  const handleImportFile = useCallback((file: File) => {
    startTransition(() => {
      void onImport(file);
    });
  }, [onImport]);

  const handleEditRow = useCallback((row: TableRow) => openFormEditor(row), [openFormEditor]);
  const handleViewRow = useCallback((row: TableRow) => {
    setViewingRow(row);
    if ((row as Record<string, unknown>)._lightweight) {
      const token = String((row as Record<string, unknown>).publicToken || row.id || "").trim();
      if (!token) return;
      fetch(`/api/items/${module}/${encodeURIComponent(token)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.item) {
            setViewingRow((curr) => (curr && String(curr.id) === String(row.id) ? (data.item as TableRow) : curr));
          }
        })
        .catch(() => {});
    }
  }, [module]);
  const handleDeleteRow = useCallback((row: TableRow) => setDeleteId(row.id as string | number), []);
  const handleReopenRow = useCallback((row: TableRow) => {
    setReopenId(Number(row.id as string | number));
    setReopenReason("");
  }, []);
  const handlePrevPage = useCallback(() => goToPage(Math.max(1, safePage - 1)), [safePage, goToPage]);
  const handleNextPage = useCallback(() => goToPage(Math.min(totalPages, safePage + 1)), [safePage, totalPages, goToPage]);
  const handleCloseView = useCallback(() => {
    setViewingRow(null);
    setActiveTab(null);
  }, []);
  const handleEditView = useCallback(() => {
    openFormEditor(viewingRow);
  }, [openFormEditor, viewingRow]);
  const handleDeleteCancel = useCallback(() => setDeleteId(null), []);
  const handleDeleteConfirm = useCallback(() => {
    if (viewingRow && deleteId !== null && String(viewingRow.id) === String(deleteId)) {
      setViewingRow(null);
      setActiveTab(null);
    }
    performSingleDelete();
  }, [viewingRow, deleteId, performSingleDelete]);
  const handleReopenCancel = useCallback(() => setReopenId(null), []);
  const handleReopenConfirm = useCallback(async () => {
    if (!reopenId) return;
    const reason = reopenReason.trim() || "Re-opened";
    startTransition(async () => {
      await fetch(`/api/items/bugs`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: reopenId, status: "open" }),
      });
      setReopenId(null);
      setReopenReason("");
      toast(`Bug re-opened: ${reason}`, "success");
      refreshPage();
    });
  }, [reopenId, reopenReason, refreshPage]);
  const handleFormChange = useCallback(() => {
    setFormDirty(true);
    if (!editingRow) {
      const form = document.getElementById(`${module}-form`) as HTMLFormElement | null;
      if (form) {
        const formData = new FormData(form);
        const data: Record<string, string> = {};
        formData.forEach((val, key) => {
          if (typeof val === "string") data[key] = val;
        });
        saveFormDraft(`module_${module}`, data);
      }
    }
  }, [editingRow, module]);
  const handleAdd = useCallback(() => {
    const hasProjectField = resolvedConfig.fields.some((f) => f.name === "project");
    if (hasProjectField && (!relatedOptions.project || relatedOptions.project.length === 0)) {
      toast("No project found. Please create a project first before creating items.", "error");
    }
    openFormEditor();
  }, [openFormEditor, relatedOptions.project, resolvedConfig.fields]);

  return (
    <div className="space-y-6">
      {!viewingRow && <Breadcrumb crumbs={crumbs} />}
      <ModuleWorkspaceShell
        module={module}
        config={resolvedConfig as ModuleConfig}
        topContent={topContent}
        showForm={showForm}
        viewMode={viewMode}
        hasKanban={hasKanban}
        pending={pending}
        refreshing={refreshing}
        hiddenFields={hiddenFields}
        fieldIcons={fieldIcons}
        fieldErrors={fieldErrors}
        setFieldErrors={setFieldErrors}
        canAdd={effectiveCanAdd}
        canEdit={effectiveCanEdit}
        canDelete={effectiveCanDelete}
        isViewer={isViewer}
        relatedOptions={relatedOptions}
        selectValues={selectValues}
        openSelectField={openSelectField}
        attachments={attachments}
        duplicates={duplicates}
        sprintDuplicate={sprintDuplicate}
        lastSprint={lastSprint}
        dateWarnings={dateWarnings}
        editingRow={editingRow}
        visibleRows={visibleRows}
        kanbanRows={filteredKanbanRows}
        visibleColumns={visibleColumns}
        safePage={safePage}
        totalPages={totalPages}
        totalItems={totalItems}
        statusOptions={statusOptions}
        assigneeOptions={assigneeOptions}
        pendingDeleteId={pendingDeleteId}
        deleteOpen={deleteId !== null}
        deleteExternalTicket={
          deleteId !== null && module === "bugs"
            ? String(localRows.find((r) => String(r.id) === String(deleteId))?.externalTicket ?? "").trim() || null
            : null
        }
        reopenOpen={reopenId !== null}
        reopenReason={reopenReason}
        viewingRow={viewingRow}
        search={search}
        onSearchChange={handleSearchChange}
        filterOptions={filterOptions}
        activeFilters={activeFilters}
        onFilterChange={handleFilterChange}
        allColumns={config.columns}
        visibleColumnKeys={visibleColumnKeys}
        onToggleColumn={handleToggleColumn}
        onResetColumns={handleResetColumns}
        onToggleForm={handleToggleForm}
        onSetViewMode={setViewMode}
        onImportFile={handleImportFile}
        onFormChange={handleFormChange}
        onSubmit={handleFormSubmit}
        onCancelForm={closeFormEditor}
        checkDuplicates={checkDuplicates}
        checkSprintDuplicate={checkSprintDuplicate}
        setOpenSelectField={setOpenSelectField}
        setSelectValues={setSelectValues}
        setAttachments={setAttachments}
        setDateWarnings={setDateWarnings}
        setSprintDuplicate={setSprintDuplicate}
        versionSequenceLabel={versionSequenceLabel}
        versionSequenceDefaultValue={versionSequenceDefaultValue || versionSequenceDefault}
        onAdd={handleAdd}
        onEditRow={handleEditRow}
        onViewRow={handleViewRow}
        onDeleteRow={handleDeleteRow}
        onReopenRow={handleReopenRow}
        onPrevPage={handlePrevPage}
        onNextPage={handleNextPage}
        onGoToPage={handleGoToPage}
        selectedIds={selectedIds}
        onToggleSelect={handleToggleSelect}
        onToggleSelectAll={handleToggleSelectAll}
        onBulkDelete={handleBulkDelete}
        onBulkStatusChange={handleBulkStatusChange}
        onBulkAssign={handleBulkAssign}
        onInlineUpdate={handleInlineUpdate}
        onReorder={handleReorder}
        reorderable={reorderable}
        onUpdateStatus={onUpdateStatus}
        onBatchReorder={onBatchReorder}
        onDeleteConfirm={handleDeleteConfirm}
        onDeleteCancel={handleDeleteCancel}
        onReopenReasonChange={setReopenReason}
        onReopenCancel={handleReopenCancel}
        onReopenConfirm={handleReopenConfirm}
        onCloseView={handleCloseView}
        onEditView={handleEditView}
        initialTab={activeTab}
        onTabChange={handleTabChange}
      />
      <ImportErrorsModal
        isOpen={importErrors !== null}
        errors={importErrors ?? []}
        onClose={() => setImportErrors(null)}
      />
    </div>
  );
}
