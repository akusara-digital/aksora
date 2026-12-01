"use client";

import { type Dispatch, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { CaretDown, Check } from "@phosphor-icons/react";
import { FormFieldError } from "@/components/shared/form-field-error";
import { cn } from "@/lib/utils";
import { usePortalDropdown } from "@/hooks/use-portal-dropdown";
import type { FieldOption, FormField } from "@/components/module/module-workspace-form-field";
import { ProjectDropdownContent } from "@/components/projects/project-dropdown-content";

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

  return (
    <div className="space-y-0" data-custom-select>
      <div className="relative">
        <input type="hidden" name={field.name} value={selectedValue} readOnly />
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpenSelectField(isOpen ? null : field.name)}
          className={cn(
            "flex min-h-10 w-full items-center justify-between gap-3 rounded-none border bg-white px-4 py-3 text-left text-sm text-gray-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-500/15",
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
              className={cn(
                "rounded-md border border-slate-200 bg-white shadow-lg",
                field.name === "project" ? "overflow-hidden" : "max-h-56 overflow-y-auto overscroll-contain py-1"
              )}
            >
            {field.name === "project" ? (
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
            ) : options.length > 0 ? (
              options.map((option) => {
                const isSelected = selectedValue === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setSelectValues((p) => ({ ...p, [field.name]: option.value }));
                      setOpenSelectField(null);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium transition cursor-pointer",
                      isSelected
                        ? "bg-blue-50 font-semibold text-blue-700"
                        : "text-slate-700 hover:bg-slate-50 hover:text-slate-900",
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    {isSelected && <Check size={12} weight="bold" className="text-blue-600 shrink-0 ml-1.5" />}
                  </button>
                );
              })
            ) : (
              <div className="p-3 text-center text-xs text-slate-500">
                <p>No options available.</p>
              </div>
            )}
            </div>,
            document.body,
          )}
      </div>
      <FormFieldError message={fieldError} />
    </div>
  );
}

