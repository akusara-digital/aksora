"use client";

import { createPortal } from "react-dom";
import { CaretDown, SquaresFour } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { usePortalDropdown } from "@/hooks/use-portal-dropdown";
import { ProjectDropdownContent } from "@/components/projects/project-dropdown-content";

export interface ModalProjectSelectorProps {
  project: string;
  onProjectChange: (project: string) => void;
  projectOptions?: Array<{ label: string; value: string }>;
  showDivider?: boolean;
  className?: string;
}

export function ModalProjectSelector({
  project,
  onProjectChange,
  projectOptions = [],
  showDivider = true,
  className,
}: ModalProjectSelectorProps) {
  const { setOpen, toggle, triggerRef, menuRef, ready, portalStyle } = usePortalDropdown({
    width: 256,
    estHeight: 280,
  });

  const currentOption = projectOptions.find((o) => o.value === project || o.label === project);
  const hasNoProjects = projectOptions.length === 0;
  const isMissingProject = !project || project === "Select Project" || project === "Choose project";
  const displayLabel = currentOption
    ? currentOption.label
    : project && !isMissingProject
    ? project
    : hasNoProjects
    ? "Create Project First *"
    : "Select Project *";

  return (
    <div className={cn("flex items-center gap-2 min-w-0", className)}>
      {showDivider && <span className="text-slate-300 font-medium select-none">/</span>}
      <div className="relative inline-block text-left min-w-0">
        <button
          ref={triggerRef}
          type="button"
          onClick={toggle}
          className={cn(
            "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition cursor-pointer shadow-2xs max-w-full",
            hasNoProjects
              ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 ring-1 ring-amber-300/40"
              : isMissingProject
              ? "border-blue-300 bg-blue-50/70 text-blue-900 hover:bg-blue-100/70 ring-1 ring-blue-300/30"
              : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50/80"
          )}
          title="Select project"
        >
          <SquaresFour
            size={14}
            weight="bold"
            className={hasNoProjects ? "text-amber-600 shrink-0" : isMissingProject ? "text-blue-600 shrink-0" : "text-slate-500 shrink-0"}
          />
          <span className="max-w-[150px] sm:max-w-[200px] truncate">{displayLabel}</span>
          <CaretDown size={12} weight="bold" className={hasNoProjects ? "text-amber-500 shrink-0" : "text-slate-400 shrink-0"} />
        </button>

        {ready &&
          createPortal(
            <div
              ref={menuRef}
              style={portalStyle}
              className="w-64 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg animate-in fade-in zoom-in-95 duration-100"
            >
              <ProjectDropdownContent
                options={projectOptions}
                selectedValue={project}
                onSelect={(val) => onProjectChange(val)}
                onClose={() => setOpen(false)}
                title="Select Project"
                emptyTitle="No projects found"
                emptySubtitle="Create a project first."
              />
            </div>,
            document.body,
          )}
      </div>
    </div>
  );
}
