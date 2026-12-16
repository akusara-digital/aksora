"use client";

import Link from "next/link";
import { Check } from "@phosphor-icons/react";
import { Badge } from "@/components/shared/badge";
import { HighlightText } from "@/components/shared/highlight-text";
import { InlineStatusEditor } from "@/components/module/inline-status-editor";
import { BugTicketButton } from "@/components/bugs/bug-ticket-button";
import { cn, formatDate, formatRelativeTime, formatDuration, calculateDurationFromTime, parseEvidenceValue } from "@/lib/utils";
import { getRoleLabel } from "@/lib/roles";
import type { ModuleKey } from "@/lib/modules";
import type { TableRow } from "@/components/module/module-workspace-table-row";

type Column = {
  key: string;
  label: string;
  tone?: "priority" | "severity" | "status";
  multiline?: boolean;
  link?: boolean;
  internalLink?: (row: TableRow) => string;
};

type ModuleWorkspaceCellProps = {
  module: ModuleKey;
  row: TableRow;
  column: Column;
  value: unknown;
  onInlineUpdate?: (rowId: string | number, field: string, value: string) => void;
  statusOptions?: Array<{ value: string; label: string }>;
  priorityOptions?: Array<{ value: string; label: string }>;
  canEdit?: boolean;
  isDateGroupHovered?: boolean;
};

function getStatusDisplay(module: ModuleKey, value: string) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (module === "tasks") {
    if (["idea", "triage", "todo"].includes(normalized)) return "Todo";
    if (["ready", "doing", "in progress", "in_progress"].includes(normalized)) return "Doing";
    if (normalized === "review") return "Review";
    if (normalized === "done") return "Done";
    if (normalized === "blocked") return "Blocked";
  }
  return value;
}

function renderNotesValue(text: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return <span>-</span>;

  return (
    <div className="space-y-1 text-xs leading-relaxed text-gray-700">
      {lines.map((line, index) => {
        const match = line.match(/^(\d+\.\s*)?(?:\*\*)?(.+?)(?:\*\*)?:\s*(.+)$/);
        if (match) {
          const [, prefix = "", title, body] = match;
          return (
            <p key={`${index}-${title}`} className="whitespace-pre-wrap break-words">
              <span className="font-semibold">{prefix}</span>
              <span className="font-bold">{title}:</span> {body}
            </p>
          );
        }
        return (
          <p key={`${index}-${line}`} className="whitespace-pre-wrap break-words">
            {line}
          </p>
        );
      })}
    </div>
  );
}

export function ModuleWorkspaceCell({ module, row, column, value: rawValue, onInlineUpdate, statusOptions, priorityOptions, canEdit, isDateGroupHovered }: ModuleWorkspaceCellProps) {
  // Sanitize "undefined"/"null" string values from bad data
  const value = (rawValue === "undefined" || rawValue === "UNDEFINED" || rawValue === "null") ? "" : rawValue;
  if (
    ((module === "test-suites" || module === "test-cases") && column.key === "testPlanLabel") ||
    (module === "test-plans" && column.key === "project") ||
    ((module === "tasks" || module === "work-logs") && column.key === "date") ||
    (module === "work-logs" && column.key === "dailyTotalMinutes")
  ) {
    const rowSpanKey =
      module === "test-plans"
        ? "projectRowSpan"
        : (module === "tasks" || module === "work-logs") && (column.key === "date" || column.key === "dailyTotalMinutes")
        ? "dateRowSpan"
        : "testPlanRowSpan";
    const rowSpan = Number(row[rowSpanKey] ?? 1);
    if (rowSpan === 0) return null;
    if (module === "work-logs" && column.key === "dailyTotalMinutes") {
      const totalMins = Number(value ?? 0) || 0;
      return (
        <td
          key={column.key}
          rowSpan={rowSpan}
          className={cn(
            "max-w-64 border-b border-gray-200/60 px-4 py-3 text-sm align-top whitespace-nowrap transition-colors duration-150",
            totalMins >= 480 ? "font-semibold text-emerald-700" : "font-semibold text-gray-900",
            isDateGroupHovered && "bg-slate-100/80",
          )}
        >
          {totalMins > 0 ? formatDuration(totalMins) : "-"}
        </td>
      );
    }
    const formattedDate =
      (module === "tasks" || module === "work-logs") && column.key === "date"
        ? formatDate(value == null ? null : String(value))
        : String(value || "-");
    return (
      <td
        key={column.key}
        rowSpan={rowSpan}
        className={cn(
          "max-w-64 border-b border-gray-200/60 px-4 py-3 text-sm text-gray-700 align-top whitespace-pre-wrap break-words transition-colors duration-150",
          (module === "tasks" || module === "work-logs") && column.key === "date" && "font-medium text-slate-800",
          isDateGroupHovered && "bg-slate-100/80",
        )}
      >
        {column.internalLink && value ? (
          <Link href={column.internalLink(row)} className="break-all font-semibold text-blue-700 hover:underline">
            <HighlightText text={formattedDate} query="" linkify={false} />
          </Link>
        ) : (
          <HighlightText text={formattedDate} query="" linkify={!column.internalLink} />
        )}
      </td>
    );
  }

  return (
    <td className={cn("max-w-64 border-b border-gray-200/60 px-4 py-3 text-sm text-gray-700 align-top whitespace-pre-wrap break-words")}>
      {column.internalLink && value ? (
        <Link href={column.internalLink(row)} className="break-all text-blue-700 font-semibold hover:underline">
          <HighlightText text={String(value)} query="" linkify={false} />
        </Link>
      ) : column.link && value && String(value).trim().startsWith("[") ? (
        (() => {
          const parsed = parseEvidenceValue(String(value));
          const firstImage = parsed.images[0];
          const firstLink = parsed.links[0];
          const parts = [
            parsed.images.length > 0 ? `${parsed.images.length} img` : "",
            parsed.links.length > 0 ? `${parsed.links.length} link` : "",
          ].filter(Boolean);
          if (firstImage) {
            return (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/70 p-1 text-xs font-bold text-blue-700">
                <img
                  src={firstImage}
                  alt="Evidence"
                  className="h-6 w-8 rounded object-cover border border-blue-200"
                />
                <span className="text-[11px] font-semibold text-blue-900 pr-1">
                  {parts.join(" · ") || "Evidence"}
                </span>
              </div>
            );
          }
          if (firstLink && /^https?:\/\//i.test(firstLink)) {
            return (
              <a href={firstLink} target="_blank" rel="noreferrer" className="break-all text-blue-600 hover:underline">
                {parsed.links.length > 1 ? `${parsed.links.length} links` : firstLink}
              </a>
            );
          }
          return (
            <span className="text-gray-700 text-xs break-words">
              <HighlightText text={String(value)} query="" linkify={true} />
            </span>
          );
        })()
      ) : column.link && value && (String(value).startsWith("data:image/") || String(value).startsWith("/api/uploads/")) ? (
        <div className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/70 p-1 text-xs font-bold text-blue-700">
          <img
            src={String(value)}
            alt="Evidence"
            className="h-6 w-8 rounded object-cover border border-blue-200"
          />
          <span className="text-[11px] font-semibold text-blue-900 pr-1">Image Evidence</span>
        </div>
      ) : column.link && value && /^https?:\/\//i.test(String(value)) ? (
        <a href={String(value)} target="_blank" rel="noreferrer" className="break-all text-blue-600 hover:underline">
          <HighlightText text={String(value)} query="" linkify={false} />
        </a>
      ) : column.link && value ? (
        <span className="text-gray-700 text-xs break-words">
          <HighlightText text={String(value)} query="" linkify={true} />
        </span>
      ) : (module === "users" || module === "assignees") && column.key === "role" ? (
        <Badge value={String(value)} displayValue={getRoleLabel(String(value))} />
      ) : column.tone === "status" && onInlineUpdate && statusOptions && canEdit ? (
        <InlineStatusEditor
          value={String(value)}
          options={statusOptions}
          onUpdate={(newVal) => onInlineUpdate(row.id, column.key, newVal)}
        />
      ) : column.tone === "priority" && onInlineUpdate && priorityOptions && canEdit ? (
        <InlineStatusEditor
          value={String(value)}
          options={priorityOptions}
          onUpdate={(newVal) => onInlineUpdate(row.id, column.key, newVal)}
        />
      ) : column.tone === "status" ? (
        <Badge value={String(value)} displayValue={getStatusDisplay(module, String(value))} />
      ) : column.tone ? (
        <Badge value={String(value)} />
      ) : column.key === "externalTicket" && module === "bugs" ? (
        <BugTicketButton
          bugId={row.id}
          externalTicket={value || row.externalTicket}
          defaultAssignee={String(row.suggestedDev || "")}
          defaultModule={String(row.module || "")}
          defaultProject={String(row.project || "")}
          size="sm"
        />
      ) : column.key === "externalTicket" ? (
        (() => {
          const rawTicket = String(value || "").trim();
          if (!rawTicket) {
            return (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-400">
                Not pushed
              </span>
            );
          }
          const isUrl = /^https?:\/\//i.test(rawTicket);
          const matchKey = rawTicket.match(/([A-Z0-9]+-\d+)/i);
          const displayKey = matchKey ? matchKey[1].toUpperCase() : (isUrl ? rawTicket.split("/").pop() : rawTicket);

          return isUrl ? (
            <a
              href={rawTicket}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 hover:text-emerald-900 shadow-2xs"
              title={`View ${displayKey} in Jira`}
            >
              <Check size={12} weight="bold" className="text-emerald-600" />
              <span>Pushed ({displayKey})</span>
            </a>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 shadow-2xs"
              title={`Jira Ticket: ${displayKey}`}
            >
              <Check size={12} weight="bold" className="text-emerald-600" />
              <span>Pushed ({displayKey})</span>
            </span>
          );
        })()
      ) : column.key === "durationMinutes" ? (
        <span className="font-medium text-gray-700">
          {formatDuration(
            (value as string | number) ||
            (row.startTime && row.endTime ? calculateDurationFromTime(row.startTime, row.endTime) : 0)
          )}
        </span>
      ) : column.key.toLowerCase().includes("date") || column.key === "createdAt" || column.key === "updatedAt" ? (
        <span className="inline-block min-w-[70px]" title={formatDate(value == null ? null : String(value))}>
          {column.key === "createdAt" || column.key === "updatedAt"
            ? formatRelativeTime(value == null ? null : String(value))
            : formatDate(value == null ? null : String(value))
          }
        </span>
      ) : module === "test-plans" && column.key === "scope" && Array.isArray(row.relatedSuites) ? (
        <div className="flex h-24 flex-col gap-1.5 overflow-y-auto pr-1 scrollbar-thin">
          {row.relatedSuites.length > 0 ? (
            row.relatedSuites.map((suite) => (
              <Link key={suite.id} href={`/test-suites/${suite.token || suite.publicToken || ""}`} className="shrink-0 rounded-sm bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100">
                {suite.title || suite.id}
              </Link>
            ))
          ) : (
            <span>-</span>
          )}
        </div>
      ) : column.key === "notes" && typeof value === "string" ? (
        <div className="max-w-[280px] max-h-24 overflow-y-auto text-sm leading-relaxed text-gray-700 break-words whitespace-normal" title={value}>
          {renderNotesValue(value)}
        </div>
      ) : column.multiline ? (
        <div className="max-w-[260px] max-h-24 overflow-y-auto text-sm leading-relaxed text-gray-700 break-words whitespace-pre-wrap" title={String(value || "")}>
          <HighlightText text={String(value || "-")} query="" />
        </div>
      ) : (
        <HighlightText text={String(value || "-")} query="" />
      )}
    </td>
  );
}

