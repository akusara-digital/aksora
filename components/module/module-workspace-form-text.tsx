"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/shared/badge";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { DurationInput } from "@/components/shared/duration-input";
import { InlineAlert } from "@/components/ui/inline-alert";
import { cn, calculateDurationFromTime, addMinutesToTime } from "@/lib/utils";
import { Info } from "@phosphor-icons/react";
import { EvidenceUploadField } from "@/components/shared/evidence-upload-field";
import type { ModuleKey } from "@/lib/modules";
import type { FormField } from "@/components/module/module-workspace-form-field";

type Row = Record<string, unknown> & { id?: string | number };
type DuplicateRow = { id: string | number; code: string; title: string; status: string };

type Props = {
 module: ModuleKey;
 field: FormField;
 editingRow: Row | null;
 fieldError?: string;
 duplicates: DuplicateRow[];
 sprintDuplicate: boolean;
 lastSprint: string | null;
 checkDuplicates: (title: string) => void;
 checkSprintDuplicate: (sprint: string) => void;
 versionSequenceLabel?: string;
 versionSequenceDefaultValue?: string;
};

function getNextVersion(version: string) {
 const match = version.match(/^(v\.?|)(\d+)\.(\d+)\.(\d+)$/i);
 if (!match) return "";
 const [, prefix, major, minor, patch] = match;
 return `${prefix}${major}.${minor}.${Number(patch) + 1}`;
}

function WorkLogDurationField({
  name,
  value,
  disabled,
  error,
  editingRow,
  module,
}: {
  name: string;
  value: string;
  disabled?: boolean;
  error?: boolean;
  editingRow: Row | null;
  module: ModuleKey;
}) {
  const [duration, setDuration] = useState<number | string>(() => {
    if (value && value !== "0") return value;
    if (module === "work-logs" && editingRow) {
      return calculateDurationFromTime(editingRow.startTime, editingRow.endTime) ?? "";
    }
    return value;
  });
  const [missingTodayMinutes, setMissingTodayMinutes] = useState<number>(0);

  useEffect(() => {
    if (module !== "work-logs" || editingRow) return;
    let active = true;
    fetch("/api/dashboard/timesheet-status")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.data) return;
        const todayMins = Number(json.data.todayMinutes ?? 0);
        setMissingTodayMinutes(Math.max(0, 480 - todayMins));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [module, editingRow]);

  useEffect(() => {
    if (module !== "work-logs") return;

    const handleFormTimeChange = (e: Event) => {
      const target = e.target as HTMLInputElement | HTMLTextAreaElement | null;
      if (!target || (target.name !== "startTime" && target.name !== "endTime")) return;
      const form = target.closest("form");
      if (!form) return;

      const startInput = form.elements.namedItem("startTime") as HTMLInputElement | HTMLTextAreaElement | null;
      const endInput = form.elements.namedItem("endTime") as HTMLInputElement | HTMLTextAreaElement | null;
      if (startInput?.value && endInput?.value) {
        const calculated = calculateDurationFromTime(startInput.value, endInput.value);
        if (calculated) {
          setDuration(calculated);
        }
      }
    };

    document.addEventListener("input", handleFormTimeChange);
    document.addEventListener("change", handleFormTimeChange);
    return () => {
      document.removeEventListener("input", handleFormTimeChange);
      document.removeEventListener("change", handleFormTimeChange);
    };
  }, [module]);

  const handleChange = (mins: number) => {
    setDuration(mins);

    // If user picks duration directly and startTime is set but endTime is empty: auto-calculate endTime
    if (module === "work-logs" && mins > 0) {
      const form = document.getElementById(`${module}-form`) as HTMLFormElement | null;
      if (form) {
        const startInput = form.elements.namedItem("startTime") as HTMLInputElement | HTMLTextAreaElement | null;
        const endInput = form.elements.namedItem("endTime") as HTMLInputElement | HTMLTextAreaElement | null;
        if (startInput?.value && (!endInput?.value || endInput.value.trim() === "")) {
          const suggestedEnd = addMinutesToTime(startInput.value, mins);
          if (suggestedEnd && endInput) {
            endInput.value = suggestedEnd;
          }
        }
      }
    }
  };

  const fillGapPreset =
    module === "work-logs" && !editingRow && missingTodayMinutes > 0
      ? {
          label: `Fill Gap (+${(missingTodayMinutes / 60).toFixed(1)}h)`,
          minutes: missingTodayMinutes,
          onSelect: () => {
            const form = document.getElementById(`${module}-form`) as HTMLFormElement | null;
            if (!form) return;
            const dateInput = form.elements.namedItem("date") as HTMLInputElement | null;
            if (dateInput && !dateInput.value) {
              dateInput.value = new Date().toISOString().slice(0, 10);
              dateInput.dispatchEvent(new Event("input", { bubbles: true }));
              dateInput.dispatchEvent(new Event("change", { bubbles: true }));
            }
          },
        }
      : null;

  return (
    <DurationInput
      name={name}
      value={duration}
      onChange={handleChange}
      disabled={disabled}
      error={error}
      extraPreset={fillGapPreset}
    />
  );
}

export function ModuleWorkspaceFormText({
 module,
 field,
 editingRow,
 fieldError,
 duplicates,
 sprintDuplicate,
 lastSprint,
 checkDuplicates,
 checkSprintDuplicate,
 versionSequenceLabel,
 versionSequenceDefaultValue,
}: Props) {
 const value = editingRow ? String(editingRow[field.name] || "") : "";
 const isLocked = Boolean(field.readonly);
 const versionValue = versionSequenceLabel?.trim() || "";
 const nextVersion = versionValue ? getNextVersion(versionValue) : "";
 const initialValue =
 field.helperKind === "version-sequence" && !editingRow
 ? (versionSequenceDefaultValue?.trim() || nextVersion || value)
 : value;
 const [versionDraft, setVersionDraft] = useState(initialValue);
 const isDuration = field.name === "durationMinutes";

 useEffect(() => {
  if (field.helperKind !== "version-sequence") return;
  queueMicrotask(() => setVersionDraft(initialValue));
 }, [field.helperKind, initialValue]);

 if (isDuration) {
  return (
    <div className="space-y-1">
      <WorkLogDurationField
        name={field.name}
        value={value}
        disabled={isLocked}
        error={!!fieldError}
        editingRow={editingRow}
        module={module}
      />
      <FormFieldError message={fieldError} />
    </div>
  );
 }

 if (isLocked) {
 return (
 <div className="flex min-h-10 w-full items-center rounded-lg border border-blue-200/80 bg-blue-50/60 px-4 py-2.5 text-sm font-medium text-blue-900 cursor-not-allowed select-none transition dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300">
 {value || "-"}
 <input type="hidden" name={field.name} value={value} />
 </div>
 );
 }

 if (field.name === "evidence") {
   return (
     <div className="space-y-1">
       <EvidenceUploadField
         name={field.name}
         defaultValue={initialValue}
         placeholder={field.placeholder}
         disabled={isLocked}
       />
       <FormFieldError message={fieldError} />
     </div>
   );
 }

 if (field.kind === "textarea") {
   return (
     <div className="space-y-0 h-full flex flex-col">
       <div className="relative flex-1 flex flex-col">
         <AutoResizeTextarea
           name={field.name}
           defaultValue={initialValue}
           syncGroup={
             field.name === "expectedResult" || field.name === "actualResult"
               ? "module-workspace-expected-actual"
               : undefined
           }
           rows={field.rows ?? 1}
           minHeight={field.rows && field.rows >= 3 ? 96 : field.rows === 2 ? 64 : 40}
           maxHeight={280}
           required={field.required}
           placeholder={field.placeholder ?? `Enter ${field.label}`}
           disabled={module === "test-plans" && field.name === "scope"}
           error={!!fieldError}
           className={cn(
             "w-full flex-1",
             module === "test-plans" &&
               field.name === "scope" &&
               "border-blue-200/80 bg-blue-50/60 text-blue-900 cursor-not-allowed select-none",
           )}
         />
       </div>
       <FormFieldError message={fieldError} />
     </div>
   );
 }

 return (
 <div className="space-y-0">
 <div className="relative flex items-center">
 <AutoResizeTextarea
 rows={1}
 minHeight={40}
 name={field.name}
 value={
   field.helperKind === "version-sequence"
     ? versionDraft
     : undefined
 }
 defaultValue={
   field.helperKind === "version-sequence"
     ? undefined
     : initialValue
 }
 required={field.required}
 placeholder={field.placeholder ?? `Enter ${field.label}`}
 disabled={module === "test-plans" && field.name === "scope"}
 onChange={(e) => {
 if (field.helperKind === "version-sequence") {
 setVersionDraft(e.target.value);
 }
 if (field.name === "title" || field.name === "caseName") {
 checkDuplicates(e.target.value);
 }
 if (field.name === "sprint") {
 checkSprintDuplicate(e.target.value);
 }
 }}
 className={cn(
   "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition-[border-color,box-shadow,background-color] hover:border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:border-blue-200/80 disabled:bg-blue-50/60 disabled:text-blue-900 disabled:cursor-not-allowed dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100",
   field.helperKind === "version-sequence" && "pr-10",
   module === "test-plans" &&
     field.name === "scope" &&
     "border-blue-200/80 bg-blue-50/60 text-blue-900 cursor-not-allowed select-none",
   fieldError && "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15",
 )}
 />
 {field.helperKind ==="version-sequence" && (
 <span
 className="group absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center  text-sky-600 outline-none"
 >
 <Info size={14} weight="bold" />
 <span className="pointer-events-none absolute right-0 bottom-full z-20 mb-2 w-max max-w-[240px] translate-y-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 opacity-0 shadow-lg transition group-hover:translate-y-0 group-hover:opacity-100">
 {versionValue ? (
 <>
 Based on <span className="font-bold">{versionValue}</span>
 {nextVersion ? (
 <>
 {""}
 | next <span className="font-bold">{nextVersion}</span>
 </>
 ) : null}
 </>
 ) : (
"Version auto-filled from the latest entry."
 )}
 </span>
 </span>
 )}
 </div>
 {field.name ==="sprint" && lastSprint && (
 <div className="flex items-center gap-1.5 text-xs text-gray-500">
 <span>
 Last sprint: <span className="font-bold text-gray-700">{lastSprint}</span>
 </span>
 </div>
 )}
  {field.name ==="sprint" && sprintDuplicate && (
  <InlineAlert
  variant="warning"
  message="Sprint name already exists - you can still continue, but this may link to an existing sprint."
  className="animate-in fade-in duration-150"
  />
  )}
  {(field.name ==="title" || field.name ==="caseName") && duplicates.length > 0 && (
  <div className="animate-in fade-in  duration-150">
  <InlineAlert
  variant="warning"
  title={`Potential Duplicates Found (${duplicates.length})`}
  message="Please check these items before creating a new one to avoid redundancy."
  />
  <div className="space-y-2">
  {duplicates.map((dup) => (
 <Link
 key={dup.id}
 href={`/${module ==="tasks" ?"tasks" :"bugs"}?id=${dup.id}`}
 target="_blank"
 className="group flex items-center justify-between gap-3  border border-amber-200 bg-white p-2.5 text-xs transition hover:border-amber-400"
 >
 <div className="min-w-0 flex items-center gap-3">
 <span className="shrink-0 font-bold text-amber-600">{dup.code}</span>
 <span className="truncate font-medium text-gray-700">{dup.title}</span>
 </div>
 <Badge value={dup.status} className="shrink-0 text-[11px]" />
  </Link>
  ))}
  </div>
  </div>
  )}
 <FormFieldError message={fieldError} />
 </div>
 );
}

