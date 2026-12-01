"use client";

import { Sparkle, PencilSimple } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";

export type BugCreateMode = "manual" | "ai";

interface BugModalModeSelectorProps {
  mode: BugCreateMode;
  onChange: (mode: BugCreateMode) => void;
}

export function BugModalModeSelector({ mode, onChange }: BugModalModeSelectorProps) {
  return (
    <div className="flex items-center gap-1.5">
      {/* Mobile compact select menu */}
      <div className="sm:hidden">
        <CustomSelect
          value={mode}
          onChange={(val) => onChange(val as BugCreateMode)}
          aria-label="Creation Mode"
          options={[
            { value: "ai", label: "By AI (Fast)" },
            { value: "manual", label: "Manual" },
          ]}
          className="h-7 w-auto min-w-[115px] rounded-md border-gray-200 px-2 py-1 text-xs font-semibold text-gray-800"
        />
      </div>

      {/* Desktop segmented buttons */}
      <div className="hidden sm:inline-flex rounded-lg border border-gray-200 bg-gray-100 p-0.5 text-xs font-semibold">
        <button
          type="button"
          onClick={() => onChange("ai")}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-2.5 py-1 transition cursor-pointer",
            mode === "ai"
              ? "bg-white text-blue-600 shadow-xs"
              : "text-gray-500 hover:text-blue-600",
          )}
        >
          <Sparkle size={13} weight="bold" className="text-blue-600" />
          <span>By AI (Fast)</span>
        </button>
        <button
          type="button"
          onClick={() => onChange("manual")}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-2.5 py-1 transition cursor-pointer",
            mode === "manual"
              ? "bg-white text-gray-900 shadow-xs"
              : "text-gray-500 hover:text-gray-900",
          )}
        >
          <PencilSimple size={13} weight="bold" />
          <span>Manual</span>
        </button>
      </div>
    </div>
  );
}
