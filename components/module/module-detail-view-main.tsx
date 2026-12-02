"use client";

import { type ReactNode, type RefObject } from "react";
import { Paperclip } from "@phosphor-icons/react";
import { renderFieldValue, type FieldConfig } from "@/components/module/module-detail-field-renderer";
import { ActivityTab } from "@/components/module/module-view-modal-parts";
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { EvidenceUploadField } from "@/components/shared/evidence-upload-field";
import { CommentsSection } from "@/components/shared/comments-section";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import type { TableRow } from "@/components/module/module-workspace-table-row";

export function ModuleDetailViewMain({
  row,
  module,
  contentFields,
  fieldIcons,
  setLightboxSrc,
  activityRef,
  isEditing = false,
  draft,
  onDraftChange,
}: {
  row: TableRow;
  module: string;
  contentFields: FieldConfig[];
  fieldIcons: Record<string, ReactNode>;
  setLightboxSrc: (src: string) => void;
  activityRef: RefObject<HTMLDivElement | null>;
  isEditing?: boolean;
  draft?: Record<string, string>;
  onDraftChange?: (field: string, value: string) => void;
}) {
  const evidenceField = contentFields.find((f) => f.name === "evidence");
  const evidenceValue = isEditing
    ? (draft?.evidence ?? String(row.evidence ?? ""))
    : evidenceField
      ? String(row[evidenceField.name] ?? "").trim()
      : "";
  const otherFields = contentFields.filter(
    (f) => f.name !== "evidence" && f.name !== "title" && f.name !== "caseName" && f.name !== "name",
  );

  return (
    <div className="min-w-0 flex-1 space-y-6">
      {otherFields.map((field) => (
        <section key={field.name}>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-gray-900">
            {fieldIcons[field.name]}
            {field.label}
          </h3>
          {isEditing && onDraftChange ? (
            field.kind === "textarea" || field.name === "stepsToReproduce" || field.name === "description" || field.name === "expectedResult" || field.name === "actualResult" || field.name === "notes" ? (
              <AutoResizeTextarea
                value={draft?.[field.name] ?? String(row[field.name] ?? "")}
                onChange={(e) => onDraftChange(field.name, e.target.value)}
                rows={3}
                maxHeight={320}
                className="w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
            ) : (
              <AutoResizeTextarea
                rows={1}
                minHeight={36}
                value={draft?.[field.name] ?? String(row[field.name] ?? "")}
                onChange={(e) => onDraftChange(field.name, e.target.value)}
                className="w-full border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
            )
          ) : (
            renderFieldValue(field, row, setLightboxSrc)
          )}
        </section>
      ))}

      <section>
        <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-gray-900">
          <Paperclip size={16} className="text-gray-400" />
          Attachments
        </h3>
        {isEditing && onDraftChange ? (
          <EvidenceUploadField
            value={evidenceValue}
            onChange={(val) => onDraftChange("evidence", val)}
          />
        ) : (
          <AttachmentsPanel
            value={evidenceValue}
            title={String(row.title ?? row.caseName ?? row.name ?? "")}
            dateAdded={String(row.updatedAt ?? row.createdAt ?? "")}
            addedBy={String(row.reportedBy || row.author || row.person || row.createdBy || "")}
            onPreview={setLightboxSrc}
          />
        )}
      </section>

      {(module === "tasks" || module === "bugs") && row.id !== undefined && (
        <section className="border-t border-gray-100 pt-4">
          <CommentsSection
            entityType={module === "bugs" ? "Bug" : "Task"}
            entityId={String(row.id)}
          />
        </section>
      )}

      <section ref={activityRef} className="border-t border-gray-100 pt-4">
        <ActivityTab module={module} itemId={row.id} />
      </section>
    </div>
  );
}
