"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { ModuleKey } from "@/lib/modules";
import { generateDeploymentNotes } from "@/lib/deployment-notes";
import type { FormField } from "@/components/module/module-workspace-form-field";
import { parseFieldError } from "@/components/module/module-workspace-utils";
import {
  refreshWorkspace,
  requestModuleJson,
  showApiError,
  showApiSuccess,
  type ApiPayload,
} from "@/components/module/use-module-workspace-actions-helpers";
import type { TableRow } from "@/components/module/module-workspace-table-row";
import { clearFormDraft } from "@/lib/form-draft-cache";
import { getSicmundusAuthPayload } from "@/lib/sicmundus-client";

type Row = TableRow;

export type CrudArgs = {
  module: ModuleKey;
  configFields: FormField[];
  editingRow: Row | null;
  router: { refresh: () => void };
  toast: (message: string, type?: "success" | "error" | "info", options?: Record<string, unknown>) => void;
  startTransition: (callback: () => void) => void;
  deleteId: string | number | null;
  pendingDeleteId: string | number | null;
  undoTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  setRefreshing: Dispatch<SetStateAction<boolean>>;
  setRows: Dispatch<SetStateAction<Row[]>>;
  setShowForm: Dispatch<SetStateAction<boolean>>;
  setEditingRow: Dispatch<SetStateAction<Row | null>>;
  setViewingRow?: Dispatch<SetStateAction<Row | null>>;
  setFieldErrors: Dispatch<SetStateAction<Record<string, string>>>;
  setDuplicates: Dispatch<SetStateAction<Array<{ id: number; code: string; title: string; status: string }>>>;
  setSprintDuplicate: Dispatch<SetStateAction<boolean>>;
  setLastSprint: Dispatch<SetStateAction<string | null>>;
  setAttachments: Dispatch<SetStateAction<unknown[]>>;
  setDateWarnings: Dispatch<SetStateAction<Record<string, "past" | "future">>>;
  setFormDirty: Dispatch<SetStateAction<boolean>>;
  setPendingDeleteId: Dispatch<SetStateAction<string | number | null>>;
  setDeleteId: Dispatch<SetStateAction<string | number | null>>;
  setKanbanRows: Dispatch<SetStateAction<Row[]>>;
  setImportErrors: Dispatch<SetStateAction<{ row: number; message: string }[] | null>>;
};

export function createCrudActions(args: CrudArgs) {
  const {
    module,
    configFields,
    editingRow,
    router,
    toast,
    startTransition,
    deleteId,
    pendingDeleteId: _pendingDeleteId,
    undoTimerRef: _undoTimerRef,
    setRefreshing,
    setRows,
    setShowForm,
    setEditingRow,
    setViewingRow,
    setFieldErrors,
    setDuplicates,
    setSprintDuplicate,
    setLastSprint,
    setAttachments,
    setDateWarnings,
    setPendingDeleteId,
    setDeleteId,
    setKanbanRows,
    setImportErrors,
  } = args;

  function refreshPage() {
    refreshWorkspace(router, setRefreshing);
  }

  function closeFormEditor() {
    setShowForm(false);
  }

  function resetCreateFormState() {
    const form = document.getElementById(`${module}-form`) as HTMLFormElement | null;
    form?.reset();
    localStorage.removeItem(`draft-${module}`);
    clearFormDraft(`module_${module}`);
    setDuplicates([]);
    setSprintDuplicate(false);
    setLastSprint(null);
    setAttachments([]);
    setDateWarnings({});
  }

  function finishCreateSuccess(message?: string) {
    setFieldErrors({});
    toast(message ?? "Data saved successfully.", "success");
    resetCreateFormState();
    closeFormEditor();
    refreshPage();
  }

  function finishUpdateSuccess(message?: string) {
    setFieldErrors({});
    toast(message ?? "Data updated successfully.", "success");
    setEditingRow(null);
    closeFormEditor();
    refreshPage();
  }

  function patchRow(id: string | number, patch: Record<string, unknown>) {
    setRows((current) =>
      current.map((row) => (String(row.id) === String(id) ? { ...row, ...patch } : row)),
    );
    setKanbanRows((current) =>
      current.map((row) => (String(row.id) === String(id) ? { ...row, ...patch } : row)),
    );
    setViewingRow?.((current) =>
      current && String(current.id) === String(id) ? { ...current, ...patch } : current,
    );
  }

  function handleFormSubmit(formData: FormData) {
    startTransition(() => {
      if (editingRow) {
        void onUpdate(formData);
      } else {
        void onCreate(formData);
      }
    });
  }

  async function onCreate(formData: FormData) {
    if (module === "work-logs") {
      const sicAuth = getSicmundusAuthPayload();
      if (sicAuth.username) formData.set("sicmundusUsername", sicAuth.username);
      if (sicAuth.password) formData.set("sicmundusPassword", sicAuth.password);
    }
    const { ok, data } = await requestModuleJson<ApiPayload>(`/api/items/${module}`, {
      method: "POST",
      body: formData,
    });
    if (!ok) {
      const errMsg = data.error ?? "Failed to save data.";
      showApiError(toast, data, "Failed to save data.");
      setFieldErrors(parseFieldError(configFields, errMsg));
      return;
    }

    // Optimistic: add new row to local state if server returns the created item
    const createdItem = data.item ?? data.data;
    if (createdItem) {
      const newRow = createdItem as Row;
      setRows((prev) => [newRow, ...prev]);
      setKanbanRows((prev) => [newRow, ...prev]);
    }

    finishCreateSuccess(data.message);
    if (module === "work-logs") {
      window.dispatchEvent(new Event("aksora:work-log-status-refresh"));
    }
  }

  async function onUpdate(formData: FormData) {
    if (!editingRow) return;

    const rawEntry = Object.fromEntries(formData.entries());
    // Sanitize: prevent literal "undefined" strings from being stored
    const entry: Record<string, FormDataEntryValue> = {};
    for (const [key, value] of Object.entries(rawEntry)) {
      entry[key] = value === "undefined" ? "" : value;
    }
    if (module === "deployments") {
      entry.notes = generateDeploymentNotes(String(entry.changelog ?? ""));
    }

    // Optimistic update BEFORE API call (keep Sicmundus creds out of optimistic row patch)
    const optimisticPatch = Object.fromEntries(
      Object.entries(entry).map(([key, value]) => [key, String(value ?? "")]),
    );
    patchRow(editingRow.id, optimisticPatch);

    if (module === "work-logs") {
      const sicAuth = getSicmundusAuthPayload();
      if (sicAuth.username) entry.sicmundusUsername = sicAuth.username;
      if (sicAuth.password) entry.sicmundusPassword = sicAuth.password;
    }

    const { ok, data } = await requestModuleJson<ApiPayload>(`/api/items/${module}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editingRow.id,
        entry,
      }),
    });
    if (!ok) {
      const errMsg = data.error ?? "Failed to update data.";
      showApiError(toast, data, "Failed to update data.");
      setFieldErrors(parseFieldError(configFields, errMsg));
      // Revert optimistic update on failure
      router.refresh();
      return;
    }

    const updatedItem = data.item ?? data.data;
    if (updatedItem) {
      patchRow(editingRow.id, updatedItem as Record<string, unknown>);
    }

    finishUpdateSuccess(data.message);
    if (module === "work-logs") {
      window.dispatchEvent(new Event("aksora:work-log-status-refresh"));
    }
  }

  async function onImport(file: File) {
    const formData = new FormData();
    formData.append("file", file);

    const { ok, data } = await requestModuleJson<ApiPayload>(`/api/import/${module}`, {
      method: "POST",
      body: formData,
    });
    if (!ok) {
      if (data.errors && data.errors.length > 0) {
        setImportErrors(data.errors);
      } else {
        showApiError(toast, data, "Import failed.");
      }
      return;
    }

    showApiSuccess(toast, data, "Import successful.");
    refreshPage();
  }

  async function onDelete(id: number | string) {
    const headers: Record<string, string> = {};
    if (module === "work-logs") {
      const sicAuth = getSicmundusAuthPayload();
      if (sicAuth.username && sicAuth.password) {
        headers["x-sicmundus-user"] = sicAuth.username;
        headers["x-sicmundus-pass"] = sicAuth.password;
      }
    }
    const { ok, data } = await requestModuleJson<ApiPayload>(`/api/items/${module}?id=${id}`, {
      method: "DELETE",
      headers: Object.keys(headers).length > 0 ? headers : undefined,
    });
    if (!ok) {
      showApiError(toast, data, "Failed to delete data.");
      return;
    }
    showApiSuccess(toast, data, "Data deleted successfully.");
    setRows((current) => current.filter((row) => String(row.id) !== String(id)));
    setKanbanRows((current) => current.filter((row) => String(row.id) !== String(id)));
    if (module === "work-logs") {
      window.dispatchEvent(new Event("aksora:work-log-status-refresh"));
    }
    router.refresh();
  }

  function performSingleDelete() {
    if (deleteId === null) return;
    const idToDelete = deleteId;
    setDeleteId(null);
    setPendingDeleteId(null);
    void onDelete(idToDelete);
  }

  async function onUpdateStatus(id: number | string, status: string, sortOrder?: number) {
    const { ok, data } = await requestModuleJson<ApiPayload>(`/api/items/${module}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status, sortOrder }),
    });
    if (!ok) {
      showApiError(toast, data, "Failed to update status.");
      return;
    }
    showApiSuccess(toast, data, "Status updated successfully.");
    const patch = { status, ...(typeof sortOrder === "number" ? { sortOrder } : {}) };
    patchRow(id, patch);
    setKanbanRows((current) =>
      current.map((row) => (String(row.id) === String(id) ? { ...row, ...patch } : row)),
    );
    router.refresh();
  }

  async function onBatchReorder(items: { id: number | string; sortOrder: number; status?: string }[]) {
    // Optimistic update both table and kanban rows immediately
    const patchRows = (current: Row[]) =>
      current.map((row) => {
        const match = items.find((item) => String(item.id) === String(row.id));
        if (match) {
          return {
            ...row,
            sortOrder: match.sortOrder,
            ...(match.status ? { status: match.status } : {}),
          };
        }
        return row;
      });
    setRows(patchRows);
    setKanbanRows(patchRows);

    try {
      const res = await fetch(`/api/items/${module}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reorder: items }),
      });
      if (res.ok) {
        router.refresh();
      }
    } catch {
      // Revert on failure by refreshing from server
      router.refresh();
    }
  }

  return {
    refreshPage,
    closeFormEditor,
    handleFormSubmit,
    onImport,
    onUpdateStatus,
    onBatchReorder,
    performSingleDelete,
    patchRow,
  };
}
