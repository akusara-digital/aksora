"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, PencilSimple, Trash, PaperPlaneTilt, Checks, X, Copy, CircleNotch } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { CopyLinkButton } from "@/components/shared/copy-link-button";
import { CollaborationIndicator } from "@/components/shared/collaboration-indicator";
import { useCollaborationPresence } from "@/hooks/use-collaboration-presence";
import { ImageLightbox } from "@/components/module/module-view-modal-parts";
import { BADGE_FIELDS, METADATA_FIELDS, renderFieldValue, type FieldConfig } from "@/components/module/module-detail-field-renderer";
import { ModuleDetailViewMain } from "@/components/module/module-detail-view-main";
import { ModuleDetailViewSidebar } from "@/components/module/module-detail-view-sidebar";
import { getDetailViewCrumbs } from "@/components/module/module-workspace-utils";
import { SicmundusSyncModal } from "@/components/tasks/sicmundus-sync-modal";
import { workLogToSicmundusProp } from "@/components/tasks/sicmundus-sync-parts";
import { BugTicketButton } from "@/components/bugs/bug-ticket-button";
import { AiTaskToCasesButton } from "@/components/tasks/ai-task-to-cases-button";
import { AiBugActions } from "@/components/bugs/ai-bug-actions";
import { AiExportAutomationButton } from "@/components/test-management/ai-export-automation-button";
import { AiSessionSummaryButton } from "@/components/test-sessions/ai-session-summary-button";
import type { TableRow } from "@/components/module/module-workspace-table-row";
import type { ModuleKey } from "@/lib/modules";

type ViewTab = "details" | "activity";
const VALID_TABS: readonly ViewTab[] = ["details", "activity"];

function isValidTab(tab: string | null | undefined): tab is ViewTab {
  if (!tab) return false;
  return (VALID_TABS as readonly string[]).includes(tab);
}

type ModuleDetailViewProps = {
  row: TableRow;
  config: {
    shortTitle: string;
    fields: FieldConfig[];
  };
  fieldIcons: Record<string, ReactNode>;
  onClose: () => void;
  onEdit: () => void;
  canAdd?: boolean;
  onDuplicate?: () => void;
  canEdit: boolean;
  canDelete?: boolean;
  onDelete?: () => void;
  module: string;
  initialTab?: string | null;
  onTabChange?: (tab: string) => void;
};

export function ModuleDetailView({
  row,
  config,
  fieldIcons,
  onClose,
  onEdit,
  canAdd,
  onDuplicate,
  canEdit,
  canDelete,
  onDelete,
  module,
  initialTab,
  onTabChange,
}: ModuleDetailViewProps) {
  const router = useRouter();
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [showSicmundusModal, setShowSicmundusModal] = useState(false);
  const [isEditingInline, setIsEditingInline] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [savingInline, setSavingInline] = useState(false);
  const activityRef = useRef<HTMLDivElement | null>(null);
  const didScrollToActivity = useRef(false);

  const { editors } = useCollaborationPresence(module, row.id);

  useEffect(() => {
    if (isValidTab(initialTab) && initialTab === "activity" && !didScrollToActivity.current) {
      didScrollToActivity.current = true;
      activityRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      onTabChange?.("activity");
    }
  }, [initialTab, onTabChange]);

  useEffect(() => {
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxSrc) { setLightboxSrc(null); return; }
        onClose();
      }
    };
    document.addEventListener("keydown", keyHandler);
    return () => document.removeEventListener("keydown", keyHandler);
  }, [onClose, lightboxSrc]);

  const displayFields = config.fields.filter((field) => {
    const raw = row[field.name];
    if (raw === undefined || raw === null) return false;
    const str = String(raw).trim();
    return str !== "" && str !== "undefined" && str !== "UNDEFINED" && str !== "null";
  });

  const metadataFields = displayFields.filter(
    (f) => METADATA_FIELDS.includes(f.name) && !BADGE_FIELDS.includes(f.name),
  );
  const badgeFields = displayFields.filter((f) => BADGE_FIELDS.includes(f.name));
  const contentFields = displayFields.filter(
    (f) => !METADATA_FIELDS.includes(f.name) && !BADGE_FIELDS.includes(f.name),
  );

  const rowCode = String(row.code ?? "").trim();
  const titleFieldName =
    row.title !== undefined ? "title" : row.caseName !== undefined ? "caseName" : row.name !== undefined ? "name" : "title";
  const title = String(row.title || row.caseName || row.name || "Detail");
  const crumbs = getDetailViewCrumbs(module as ModuleKey, config.shortTitle, row);

  return (
    <div className="space-y-4">
      <Breadcrumb crumbs={crumbs} />

      {lightboxSrc && <ImageLightbox src={lightboxSrc} title={title} onClose={() => setLightboxSrc(null)} />}

      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 cursor-pointer shadow-2xs"
        >
          <ArrowLeft size={14} weight="bold" />
          Back
        </button>

        <div className="flex items-center gap-1.5">
          <CollaborationIndicator editors={editors} className="mr-2" />
          <CopyLinkButton module={module} itemId={row.id} publicToken={row.publicToken as string} activeTab="details" />
          {canDelete && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex items-center gap-1.5 rounded-sm border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 cursor-pointer shadow-2xs"
            >
              <Trash size={12} weight="bold" />
              Delete
            </button>
          )}
          {canAdd && onDuplicate && (
            <button
              type="button"
              onClick={onDuplicate}
              className="inline-flex items-center gap-1.5 rounded-sm border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer shadow-2xs"
            >
              <Copy size={12} weight="bold" />
              Duplicate
            </button>
          )}
          {canEdit && !isEditingInline && (
            <button
              type="button"
              onClick={() => onEdit()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-50 cursor-pointer shadow-2xs"
            >
              <PencilSimple size={12} weight="bold" />
              Edit
            </button>
          )}
          {canEdit && isEditingInline && (
            <>
              <button
                type="button"
                disabled={savingInline}
                onClick={() => setIsEditingInline(false)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 cursor-pointer shadow-2xs disabled:opacity-50"
              >
                <X size={12} weight="bold" />
                Cancel
              </button>
              <button
                type="button"
                disabled={savingInline}
                onClick={async () => {
                  setSavingInline(true);
                  try {
                    const res = await fetch(`/api/items/${module}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ id: row.id, entry: draft }),
                    });
                    const json = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(json.error || "Failed to save changes.");
                    toast("Changes saved", "success");
                    setIsEditingInline(false);
                    router.refresh();
                  } catch (err) {
                    toast(err instanceof Error ? err.message : "Failed to save changes.", "error");
                  } finally {
                    setSavingInline(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-sm bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 cursor-pointer shadow-2xs disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingInline ? (
                  <CircleNotch size={12} weight="bold" className="animate-spin" />
                ) : (
                  <Checks size={12} weight="bold" />
                )}
                {savingInline ? "Saving..." : "Save Changes"}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="min-w-0 flex-1 space-y-6">
          <div>
            <div className="min-w-0">
              {rowCode && <p className="text-[11px] font-semibold text-gray-400">{rowCode}</p>}
              {isEditingInline ? (
                <AutoResizeTextarea
                  rows={1}
                  minHeight={36}
                  maxHeight={200}
                  value={draft[titleFieldName] ?? title}
                  onChange={(e) => setDraft((prev) => ({ ...prev, [titleFieldName]: e.target.value }))}
                  className="mt-0.5 w-full border border-slate-300 bg-white px-3 py-1.5 text-lg font-bold leading-snug text-gray-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  aria-label="Title"
                />
              ) : (
                <h1 className="break-words whitespace-pre-wrap text-xl font-bold leading-snug text-gray-900">{title}</h1>
              )}
            </div>

            {(badgeFields.length > 0 ||
              module === "test-cases" ||
              module === "tasks" ||
              module === "test-sessions" ||
              module === "work-logs" ||
              module === "bugs") && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {badgeFields.map((field) => (
                  <span key={field.name} className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-0.5">
                    {renderFieldValue(field, row, setLightboxSrc)}
                  </span>
                ))}

                {badgeFields.length > 0 &&
                  (module === "test-cases" ||
                    module === "tasks" ||
                    module === "test-sessions" ||
                    module === "work-logs") && (
                    <span className="mx-0.5 h-4 w-px bg-gray-200" aria-hidden="true" />
                  )}

                {module === "test-cases" && (
                  <AiExportAutomationButton
                    caseName={String(row.caseName || row.title || "Test Case")}
                    preCondition={String(row.preCondition || "")}
                    testStep={String(row.testStep || "")}
                    expectedResult={String(row.expectedResult || "")}
                  />
                )}
                {module === "tasks" && <AiTaskToCasesButton task={row} />}
                {module === "bugs" && (
                  <AiBugActions
                    bug={{
                      id: Number(row.id),
                      title: String(row.title || ""),
                      stepsToReproduce: String(row.stepsToReproduce || ""),
                      actualResult: String(row.actualResult || ""),
                      project: String(row.project || ""),
                      status: String(row.status || ""),
                    }}
                  />
                )}
                {module === "test-sessions" && (
                  <AiSessionSummaryButton
                    sessionTitle={String(row.scope || row.project || row.title || "Test Session")}
                    totalCases={Number(row.totalCases || 0)}
                    passed={Number(row.passed || 0)}
                    failed={Number(row.failed || 0)}
                    blocked={Number(row.blocked || 0)}
                    failedSummary={String(row.notes || "")}
                  />
                )}
                {module === "work-logs" && (
                  <button
                    type="button"
                    onClick={() => setShowSicmundusModal(true)}
                    className="inline-flex h-8 items-center gap-1.5 border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-700 transition hover:bg-sky-100"
                  >
                    <PaperPlaneTilt size={13} weight="bold" />
                    Sync to Sicmundus
                  </button>
                )}
              </div>
            )}
          </div>

          <ModuleDetailViewMain
            row={row}
            module={module}
            contentFields={contentFields}
            fieldIcons={fieldIcons}
            setLightboxSrc={setLightboxSrc}
            activityRef={activityRef}
            isEditing={isEditingInline}
            draft={draft}
            onDraftChange={(field, value) => setDraft((prev) => ({ ...prev, [field]: value }))}
          />
        </div>
        <ModuleDetailViewSidebar
          row={row}
          metadataFields={metadataFields}
          fieldIcons={fieldIcons}
          setLightboxSrc={setLightboxSrc}
          footer={
            module === "bugs" ? (
              <BugTicketButton
                bugId={row.id}
                externalTicket={row.externalTicket}
                defaultAssignee={String(row.suggestedDev || "")}
                defaultModule={String(row.module || "")}
                defaultProject={String(row.project || "")}
                devOptions={config.fields.find((f) => f.name === "suggestedDev")?.options || []}
                layout="sidebar"
                autoSync
              />
            ) : undefined
          }
        />
      </div>

      {showSicmundusModal && (
        <SicmundusSyncModal
          isOpen={showSicmundusModal}
          onClose={() => setShowSicmundusModal(false)}
          task={workLogToSicmundusProp(row)}
        />
      )}
    </div>
  );
}
