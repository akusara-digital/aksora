"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { X, User } from "@phosphor-icons/react";
import { EvidenceUploadField } from "@/components/shared/evidence-upload-field";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { CustomSelect } from "@/components/ui/custom-select";
import { cn } from "@/lib/utils";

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
  trackerConnected?: boolean;
  trackerKind?: string;
  environment?: string;
  setEnvironment?: (val: string) => void;
  scopeLabel?: string;
  setScopeLabel?: (val: string) => void;
  workType?: string;
  setWorkType?: (val: string) => void;
  environmentOptions?: Array<{ label: string; value: string }>;
  scopeOptions?: Array<{ label: string; value: string }>;
  workTypeOptions?: Array<{ label: string; value: string }>;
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
  trackerConnected = false,
  trackerKind = "jira",
  environment = "Development",
  setEnvironment,
  scopeLabel = "",
  setScopeLabel,
  workType = "",
  setWorkType,
  environmentOptions = [],
  scopeOptions = [],
  workTypeOptions = [],
}: BugCollapsibleDetailsProps) {
  const [jiraDevs, setJiraDevs] = useState<Array<{ label: string; value: string; source: "Jira" }>>([]);
  const [devOpen, setDevOpen] = useState(false);
  const devContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/issue-trackers/jira/members")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.data)) return;
        const mapped = json.data
          .map((m: { displayName?: string; label?: string; email?: string }) => {
            const name = String(m.displayName || m.label || "").replace(/^👤\s*/, "").replace(/\s*\([^)]+@[^)]+\)$/, "").trim();
            if (!name) return null;
            const detail = m.email ? `${name} (${m.email})` : name;
            return { label: detail, value: name, source: "Jira" as const };
          })
          .filter(Boolean) as Array<{ label: string; value: string; source: "Jira" }>;
        setJiraDevs(mapped);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!devOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (devContainerRef.current && !devContainerRef.current.contains(e.target as Node)) {
        setDevOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [devOpen]);

  const mergedDevOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ label: string; value: string; source: "Aksora" | "Jira" }> = [];
    for (const opt of devOptions) {
      const val = String(opt.value || "").trim();
      if (!val || seen.has(val.toLowerCase())) continue;
      seen.add(val.toLowerCase());
      list.push({ label: opt.label || val, value: val, source: "Aksora" });
    }
    for (const opt of jiraDevs) {
      const val = opt.value.trim();
      if (!val || seen.has(val.toLowerCase())) continue;
      seen.add(val.toLowerCase());
      list.push(opt);
    }
    return list;
  }, [devOptions, jiraDevs]);

  const filteredDevs = useMemo(() => {
    const q = suggestedDev.trim().toLowerCase();
    if (!q) return mergedDevOptions;
    return mergedDevOptions.filter(
      (o) => o.value.toLowerCase().includes(q) || o.label.toLowerCase().includes(q),
    );
  }, [mergedDevOptions, suggestedDev]);

  return (
    <div className="space-y-3 pt-3 border-t border-slate-100">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div ref={devContainerRef} className="relative">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Assign Dev
          </label>
          <div className="relative flex items-center">
            <input
              type="text"
              value={suggestedDev}
              onFocus={() => setDevOpen(true)}
              onChange={(e) => {
                setSuggestedDev(e.target.value);
                setDevOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setDevOpen(false);
                if (e.key === "Enter" && devOpen && filteredDevs.length === 1) {
                  e.preventDefault();
                  setSuggestedDev(filteredDevs[0].value);
                  setDevOpen(false);
                }
              }}
              placeholder="Type name or email (free input)..."
              className="h-8 w-full rounded-none border border-slate-200 bg-white px-2.5 pr-7 text-xs text-slate-700 outline-none focus:border-blue-500"
            />
            {suggestedDev && (
              <button
                type="button"
                onClick={() => {
                  setSuggestedDev("");
                  setDevOpen(true);
                }}
                className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Clear"
              >
                <X size={12} weight="bold" />
              </button>
            )}
          </div>
          {devOpen && filteredDevs.length > 0 && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              {filteredDevs.map((opt) => {
                const isSelected = opt.value.toLowerCase() === suggestedDev.trim().toLowerCase();
                return (
                  <button
                    key={`${opt.source}-${opt.value}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setSuggestedDev(opt.value);
                      setDevOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition hover:bg-blue-50 cursor-pointer",
                      isSelected ? "bg-blue-50/70 font-semibold text-blue-700" : "text-slate-700",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <User size={12} weight="bold" className="shrink-0 text-slate-400" />
                      <span className="truncate">{opt.label}</span>
                    </span>
                    <span className={cn(
                      "shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase",
                      opt.source === "Jira" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600",
                    )}>
                      {opt.source}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Feature / Module
          </label>
          <AutoResizeTextarea
            rows={1}
            minHeight={30}
            value={moduleName}
            onChange={(e) => setModuleName(e.target.value)}
            placeholder="e.g. Checkout flow"
            className="block w-full rounded-none border border-slate-200 bg-white px-2.5 py-1.5 text-xs leading-tight text-slate-700 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-3">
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

          {trackerConnected && setWorkType && workTypeOptions.length > 0 && (
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Work Type ({trackerKind === "github" ? "GitHub" : trackerKind.charAt(0).toUpperCase() + trackerKind.slice(1)})
              </label>
              <CustomSelect
                value={workType}
                onChange={setWorkType}
                options={workTypeOptions}
                className="h-8 rounded-none border-slate-200 bg-white py-1 text-xs font-normal"
              />
            </div>
          )}

          {trackerConnected && setEnvironment && environmentOptions.length > 0 && (
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Environment Label ({trackerKind === "github" ? "GitHub" : trackerKind.charAt(0).toUpperCase() + trackerKind.slice(1)})
              </label>
              <CustomSelect
                value={environment}
                onChange={setEnvironment}
                options={environmentOptions}
                className="h-8 rounded-none border-slate-200 bg-white py-1 text-xs font-normal"
              />
            </div>
          )}

          {trackerConnected && setScopeLabel && scopeOptions.length > 0 && (
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Scope / Domain Label ({trackerKind === "github" ? "GitHub" : trackerKind.charAt(0).toUpperCase() + trackerKind.slice(1)})
              </label>
              <CustomSelect
                value={scopeLabel}
                onChange={setScopeLabel}
                options={scopeOptions}
                className="h-8 rounded-none border-slate-200 bg-white py-1 text-xs font-normal"
              />
            </div>
          )}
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
