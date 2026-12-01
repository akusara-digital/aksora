"use client";

import { Link as LinkIcon, X } from "@phosphor-icons/react";
import { EvidenceUploadField } from "@/components/shared/evidence-upload-field";
import { CustomSelect } from "@/components/ui/custom-select";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";

interface BugCollapsibleDetailsProps {
  devOptions: Array<{ label: string; value: string }>;
  suggestedDev: string;
  setSuggestedDev: (val: string) => void;
  moduleName: string;
  setModuleName: (val: string) => void;
  evidence: string;
  setEvidence: (val: string) => void;
  preconditions: string;
  setPreconditions: (val: string) => void;
  relatedItems: string;
  setRelatedItems: (val: string) => void;
}

export function BugCollapsibleDetails({
  devOptions,
  suggestedDev,
  setSuggestedDev,
  moduleName,
  setModuleName,
  evidence,
  setEvidence,
  preconditions,
  setPreconditions,
  relatedItems,
  setRelatedItems,
}: BugCollapsibleDetailsProps) {
  return (
    <div className="space-y-3 pt-3 border-t border-slate-100">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Assign Dev
          </label>
          {devOptions.length > 0 ? (
            <CustomSelect
              value={suggestedDev}
              onChange={setSuggestedDev}
              options={[{ value: "", label: "Unassigned" }, ...devOptions]}
              placeholder="Unassigned"
              className="h-8 rounded-none py-1 text-xs"
            />
          ) : (
            <AutoResizeTextarea
              rows={1}
              minHeight={32}
              value={suggestedDev}
              onChange={(e) => setSuggestedDev(e.target.value)}
              placeholder="e.g. dev@company.com"
              className="w-full rounded-none border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
            />
          )}
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Feature / Module
          </label>
          <AutoResizeTextarea
            rows={1}
            minHeight={32}
            value={moduleName}
            onChange={(e) => setModuleName(e.target.value)}
            placeholder="e.g. Checkout flow"
            className="w-full rounded-none border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Preconditions
          </label>
          <AutoResizeTextarea
            rows={1}
            minHeight={32}
            value={preconditions}
            onChange={(e) => setPreconditions(e.target.value)}
            placeholder="e.g. User logged in with standard account"
            className="w-full rounded-none border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Evidence
          </label>
          <EvidenceUploadField value={evidence} onChange={setEvidence} />
        </div>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
          Linked Items
        </label>
        <AutoResizeTextarea
          rows={1}
          minHeight={32}
          value={relatedItems}
          onChange={(e) => setRelatedItems(e.target.value)}
          placeholder="e.g. TC-042, Task #12"
          className="w-full rounded-none border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
        />
      </div>
    </div>
  );
}
