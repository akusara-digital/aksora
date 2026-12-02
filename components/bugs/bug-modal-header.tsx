"use client";

import { Lightning, ListBullets, X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { ModalProjectSelector } from "@/components/projects/modal-project-selector";

interface BugModalHeaderProps {
  title?: string;
  project: string;
  onProjectChange: (project: string) => void;
  projectOptions: Array<{ label: string; value: string }>;
  mode: "ai" | "manual";
  onModeChange: (mode: "ai" | "manual") => void;
  onClose: () => void;
  isEditing?: boolean;
}

export function BugModalHeader({
  title = "New Bug",
  project,
  onProjectChange,
  projectOptions = [],
  mode,
  onModeChange,
  onClose,
  isEditing = false,
}: BugModalHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
      {/* Left: Breadcrumb with Title & Project Dropdown */}
      <div className="flex items-center gap-2 min-w-0">
        <h3 className="text-base font-bold text-slate-900 tracking-tight shrink-0">{title}</h3>
        <ModalProjectSelector
          project={project}
          onProjectChange={onProjectChange}
          projectOptions={projectOptions}
        />
      </div>

      {/* Right: Mode Switcher & Close Button */}
      <div className="flex items-center gap-3">
        {!isEditing && (
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onModeChange("ai")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1 transition cursor-pointer",
                mode === "ai"
                  ? "bg-white text-blue-600 shadow-2xs font-bold"
                  : "text-slate-500 hover:text-slate-900",
              )}
            >
              <Lightning size={13} weight="bold" className={mode === "ai" ? "text-blue-600" : "text-slate-400"} />
              <span>Auto (AI)</span>
            </button>
            <button
              type="button"
              onClick={() => onModeChange("manual")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1 transition cursor-pointer",
                mode === "manual"
                  ? "bg-white text-slate-900 shadow-2xs font-bold"
                  : "text-slate-500 hover:text-slate-900",
              )}
            >
              <ListBullets size={13} weight="bold" className={mode === "manual" ? "text-slate-900" : "text-slate-400"} />
              <span>Manual</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          aria-label="Close"
        >
          <X size={16} weight="bold" />
        </button>
      </div>
    </div>
  );
}
