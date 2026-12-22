"use client";

import { useState, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  DotsThreeVertical,
  FileXls,
  FilePdf,
  UploadSimple,
  SlidersHorizontal,
  Check,
  ArrowsClockwise,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { usePortalDropdown } from "@/hooks/use-portal-dropdown";
import { toast } from "@/components/ui/toast";
import { getSicmundusAuthPayload } from "@/lib/sicmundus-client";

type Column = {
  key: string;
  label: string;
};

interface ModuleMoreActionsMenuProps {
  module: string;
  canAdd: boolean;
  onImportFile?: (file: File) => void;
  allColumns?: Column[];
  visibleColumnKeys?: string[];
  onToggleColumn?: (key: string) => void;
  onResetColumns?: () => void;
  buttonClassName?: string;
}

const SYNC_ALL_LABELS: Record<string, string> = {
  bugs: "Sync All Jira Status",
  tasks: "Sync All (Sicmundus)",
  "work-logs": "Sync All (Sicmundus)",
};

export function ModuleMoreActionsMenu({
  module,
  canAdd,
  onImportFile,
  allColumns,
  visibleColumnKeys,
  onToggleColumn,
  onResetColumns,
  buttonClassName,
}: ModuleMoreActionsMenuProps) {
  const router = useRouter();
  const [showColumns, setShowColumns] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { open, setOpen, toggle, triggerRef, menuRef, ready, portalStyle } = usePortalDropdown({
    align: "right",
    width: 224,
    estHeight: 280,
    offset: 6,
  });

  const syncAllLabel = SYNC_ALL_LABELS[module];

  const handleSyncAll = async () => {
    if (syncing || !syncAllLabel) return;
    setSyncing(true);
    setOpen(false);
    try {
      if (module === "bugs") {
        const res = await fetch("/api/bugs/bulk-sync-jira", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to sync Jira statuses.");
        const { syncedCount = 0, updatedCount = 0 } = json.data || {};
        if (syncedCount === 0) {
          toast("No pushed Jira tickets to sync.", "info");
        } else if (updatedCount > 0) {
          toast(`Synced ${syncedCount} bug(s) from Jira (${updatedCount} updated).`, "success");
        } else {
          toast(`Synced ${syncedCount} bug(s) from Jira. All statuses up to date.`, "info");
        }
      } else if (module === "tasks") {
        const res = await fetch("/api/integrations/sicmundus/sync-all", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(getSicmundusAuthPayload()),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Failed to sync from Sicmundus.");
        const { tasksSynced = 0, entriesSynced = 0 } = json.data || {};
        toast(`Synced ${tasksSynced} task(s) and ${entriesSynced} work log(s) from Sicmundus.`, "success");
      } else if (module === "work-logs") {
        const res = await fetch("/api/work-logs/sync-sicmundus", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(getSicmundusAuthPayload()),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) throw new Error(json.error || "Failed to sync from Sicmundus.");
        toast(json.message || "Sicmundus sync completed.", "success");
        window.dispatchEvent(new Event("aksora:work-log-status-refresh"));
      }
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Sync failed.", "error", {
        actionLabel: "Settings",
        duration: 5000,
        onAction: () => router.push("/settings/integrations"),
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          toggle();
          setShowColumns(false);
        }}
        title={syncing ? "Syncing..." : "More actions & export"}
        aria-label="More actions"
        className={cn(
          "inline-flex items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 hover:text-gray-900 cursor-pointer shadow-xs",
          buttonClassName || "h-8 w-8",
          open && "bg-gray-100 text-gray-900 border-gray-300",
        )}
      >
        {syncing ? (
          <ArrowsClockwise size={15} weight="bold" className="animate-spin text-blue-600" />
        ) : (
          <DotsThreeVertical size={16} weight="bold" />
        )}
      </button>

      {ready &&
        createPortal(
          <div
            ref={menuRef}
            style={portalStyle}
            className="w-56 rounded-lg border border-gray-200 bg-white py-1.5 shadow-lg animate-in fade-in zoom-in-95 duration-150"
          >
          {!showColumns ? (
            <>
              {syncAllLabel && (
                <>
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Sync
                  </div>
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleSyncAll()}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-blue-600 transition cursor-pointer disabled:opacity-50"
                  >
                    <ArrowsClockwise
                      size={15}
                      weight="bold"
                      className={cn("text-indigo-600 shrink-0", syncing && "animate-spin")}
                    />
                    <span>{syncing ? "Syncing..." : syncAllLabel}</span>
                  </button>
                  <div className="my-1 border-t border-gray-100" />
                </>
              )}

              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Export & Utilities
              </div>

              <a
                href={`/api/export/${module}`}
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-blue-600 transition"
              >
                <FileXls size={15} weight="bold" className="text-emerald-600 shrink-0" />
                <span>Export to Excel (.xlsx)</span>
              </a>

              <a
                href={`/api/export/${module}?format=pdf`}
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-blue-600 transition"
              >
                <FilePdf size={15} weight="bold" className="text-rose-600 shrink-0" />
                <span>Export / Print PDF</span>
              </a>

              {canAdd && onImportFile && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-blue-600 transition cursor-pointer"
                >
                  <UploadSimple size={15} weight="bold" className="text-blue-600 shrink-0" />
                  <span>Import from Excel</span>
                </button>
              )}

              {allColumns && allColumns.length > 0 && onToggleColumn && (
                <>
                  <div className="my-1 border-t border-gray-100" />
                  <button
                    type="button"
                    onClick={() => setShowColumns(true)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-blue-600 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <SlidersHorizontal size={15} weight="bold" className="text-gray-500 shrink-0" />
                      <span>Customize Columns</span>
                    </span>
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">
                      {visibleColumnKeys?.length || allColumns.length}/{allColumns.length}
                    </span>
                  </button>
                </>
              )}
            </>
          ) : (
            <div>
              <div className="flex items-center justify-between border-b border-gray-100 px-3 py-1.5">
                <button
                  type="button"
                  onClick={() => setShowColumns(false)}
                  className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  &larr; Back
                </button>
                {onResetColumns && (
                  <button
                    type="button"
                    onClick={onResetColumns}
                    className="text-[11px] font-semibold text-gray-500 hover:text-gray-800 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto px-1 py-1">
                {allColumns?.map((col) => {
                  const isVisible = visibleColumnKeys?.includes(col.key);
                  return (
                    <button
                      key={col.key}
                      type="button"
                      onClick={() => onToggleColumn?.(col.key)}
                      className={cn(
                        "flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs font-medium transition cursor-pointer",
                        isVisible
                          ? "text-gray-900 hover:bg-gray-50"
                          : "text-gray-400 hover:bg-gray-50 line-through",
                      )}
                    >
                      <span>{col.label}</span>
                      {isVisible && <Check size={13} weight="bold" className="text-blue-600" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          </div>,
          document.body,
        )}

      {/* Hidden file input for import */}
      {canAdd && onImportFile && (
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              onImportFile(file);
              setOpen(false);
            }
            event.target.value = "";
          }}
        />
      )}
    </div>
  );
}
