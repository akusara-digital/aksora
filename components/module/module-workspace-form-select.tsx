"use client";

import { type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { ArrowRight, CaretDown, Users } from "@phosphor-icons/react";
import { FormFieldError } from "@/components/shared/form-field-error";
import { cn } from "@/lib/utils";
import { usePortalDropdown } from "@/hooks/use-portal-dropdown";
import type { FieldOption, FormField } from "@/components/module/module-workspace-form-field";
import { ProjectDropdownContent } from "@/components/projects/project-dropdown-content";
import { CustomSelect } from "@/components/ui/custom-select";

const LEGACY_PRIORITY_TO_P: Record<string, string> = {
  critical: "P0",
  blocker: "P0",
  high: "P1",
  medium: "P2",
  major: "P2",
  low: "P3",
  minor: "P3",
};

const P_TO_LEGACY_PRIORITY: Record<string, string> = {
  p0: "Critical",
  p1: "High",
  p2: "Medium",
  p3: "Low",
};

export function resolveFormSelectOption(
  options: FieldOption[],
  rawValue: string,
  fieldName: string,
): FieldOption | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const exact = options.find((opt) => opt.value === trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  const byValueInsensitive = options.find((opt) => opt.value.toLowerCase() === lower);
  if (byValueInsensitive) return byValueInsensitive;

  const byLabelInsensitive = options.find((opt) => opt.label.toLowerCase() === lower);
  if (byLabelInsensitive) return byLabelInsensitive;

  if (fieldName === "priority") {
    const mappedP = LEGACY_PRIORITY_TO_P[lower];
    if (mappedP) {
      const pMatch = options.find((opt) => opt.value.toLowerCase() === mappedP.toLowerCase());
      if (pMatch) return pMatch;
    }
    const mappedLegacy = P_TO_LEGACY_PRIORITY[lower];
    if (mappedLegacy) {
      const legacyMatch = options.find((opt) => opt.value.toLowerCase() === mappedLegacy.toLowerCase());
      if (legacyMatch) return legacyMatch;
    }
  }

  return null;
}

type Row = Record<string, unknown> & { id?: string | number };

type Props = {
 field: FormField;
 editingRow: Row | null;
 fieldError?: string;
 relatedOptions: Record<string, FieldOption[]>;
 selectValues: Record<string, string>;
 openSelectField: string | null;
 setOpenSelectField: (value: string | null) => void;
 setSelectValues: Dispatch<SetStateAction<Record<string, string>>>;
};

export function ModuleWorkspaceFormSelect({
  field,
  editingRow,
  fieldError,
  relatedOptions,
  selectValues,
  openSelectField,
  setOpenSelectField,
  setSelectValues,
}: Props) {
  const rawSelectedValue = selectValues[field.name] !== undefined ? selectValues[field.name] : String(editingRow?.[field.name] ?? "");
  const isLocked = Boolean(field.readonly);
  const placeholderText = field.placeholder || `Select ${field.label}`;
  const options = relatedOptions[field.name] ?? field.options ?? [];
  const resolvedOption = resolveFormSelectOption(options, rawSelectedValue, field.name);
  const selectedValue = resolvedOption?.value ?? "";
  const isOpen = openSelectField === field.name;
  const { triggerRef, menuRef, ready, portalStyle } = usePortalDropdown({
    isOpen,
    onOpenChange: (next) => setOpenSelectField(next ? field.name : null),
    matchTriggerWidth: true,
    estHeight: 240,
  });

  if (isLocked) {
    return (
      <div className="flex min-h-10 w-full items-center rounded-lg border border-blue-200/80 bg-blue-50/60 px-4 py-2.5 text-sm font-medium text-blue-900 cursor-not-allowed select-none transition dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300">
        {resolvedOption?.label || String(editingRow?.[field.name] ?? "-") || "-"}
        <input type="hidden" name={field.name} value={selectedValue} readOnly />
      </div>
    );
  }

  if (field.name !== "project") {
    const isAssigneeField =
      field.name === "assignee" || field.name === "suggestedDev" || field.name === "tester";
    const selectOptions = isAssigneeField
      ? [{ value: "", label: "Unassigned" }, ...options.filter((opt) => opt.value !== "")]
      : options;
    const inviteUsersUrl =
      typeof window !== "undefined" && new URLSearchParams(window.location.search).get("ws")
        ? `/settings/workspaces?ws=${encodeURIComponent(new URLSearchParams(window.location.search).get("ws")!)}`
        : "/settings/workspaces";

    return (
      <div className="space-y-0" data-custom-select>
        <CustomSelect
          name={field.name}
          value={selectedValue}
          onChange={(val) => setSelectValues((p) => ({ ...p, [field.name]: val }))}
          options={selectOptions}
          placeholder={placeholderText}
          footer={
            isAssigneeField ? (
              <Link
                href={inviteUsersUrl}
                className="flex w-full items-center justify-between rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:text-blue-600 hover:bg-slate-100 transition"
              >
                <span className="flex items-center gap-1.5">
                  <Users size={13} weight="bold" />
                  <span>Invite Members</span>
                </span>
                <ArrowRight size={11} weight="bold" />
              </Link>
            ) : undefined
          }
          className={cn(
            "min-h-10 rounded-lg border-gray-200 px-4 py-2.5 text-sm font-normal text-gray-800",
            fieldError && "border-rose-400 focus:border-rose-400 focus:ring-rose-500/10",
          )}
        />
        <FormFieldError message={fieldError} />
      </div>
    );
  }

  return (
    <div className="space-y-0" data-custom-select>
      <div className="relative">
        <input type="hidden" name={field.name} value={selectedValue} readOnly />
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpenSelectField(isOpen ? null : field.name)}
          className={cn(
            "flex min-h-10 w-full items-center justify-between gap-3 rounded-lg border bg-white px-4 py-2.5 text-left text-sm text-gray-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-500/15",
            isOpen && "border-blue-500 ring-2 ring-blue-500/15",
            fieldError ? "border-rose-400 focus:border-rose-400 focus:ring-rose-500/10" : !isOpen && "border-gray-200",
          )}
        >
          <span className={cn("whitespace-normal break-words", !resolvedOption && "text-gray-400")}>
            {resolvedOption?.label || placeholderText}
          </span>
          <CaretDown
            size={14}
            weight="bold"
            className={cn(
              "shrink-0 text-gray-400 transition-transform duration-150",
              isOpen && "rotate-180 text-blue-600",
            )}
          />
        </button>

        {ready &&
          createPortal(
            <div
              ref={menuRef}
              style={portalStyle}
              className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg"
            >
              <ProjectDropdownContent
                options={options.map((o) => ({ label: o.label, value: o.value }))}
                selectedValue={selectedValue}
                onSelect={(val) => {
                  setSelectValues((p) => ({ ...p, [field.name]: val }));
                  setOpenSelectField(null);
                }}
                onClose={() => setOpenSelectField(null)}
                title=""
                emptyTitle="No projects found"
                emptySubtitle="Create a project first."
              />
            </div>,
            document.body,
          )}
      </div>
      <FormFieldError message={fieldError} />
    </div>
  );
}

