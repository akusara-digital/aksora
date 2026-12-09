"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CircleNotch, GearSix, ArrowSquareOut, WarningCircle } from "@phosphor-icons/react";
import { CustomSelect } from "@/components/ui/custom-select";
import { ProviderLogo, type ProviderKind } from "@/components/integrations/provider-logo";
import {
  saveJiraScopeHistory,
  getRememberedJiraScope,
  getRememberedJiraEnv,
} from "@/lib/form-draft-cache";

export interface PushToJiraModalProps {
  isOpen: boolean;
  onClose: () => void;
  devOptions?: Array<{ label: string; value: string }>;
  defaultAssignee?: string;
  defaultModule?: string;
  defaultProject?: string;
  defaultEnvironment?: string;
  defaultScope?: string;
  submitting?: boolean;
  hideSaveWithoutPush?: boolean;
  trackerId?: number;
  trackerKind?: string;
  initialConnected?: boolean;
  returnUrl?: string;
  onConfirmPush: (config: {
    assignee: string;
    assigneeName?: string;
    environment: string;
    scope: string;
  }) => void;
  onSaveWithoutPush?: () => void;
}

export const ENVIRONMENT_OPTIONS = [
  { label: "🏷️ Development", value: "Development" },
  { label: "🏷️ UAT", value: "UAT" },
  { label: "🏷️ Production", value: "Production" },
];

export const BASE_SCOPE_OPTIONS = [
  { label: "None (Leave empty)", value: "" },
  { label: "🖥️ Frontend", value: "Frontend" },
  { label: "⚙️ Backend", value: "Backend" },
  { label: "🤖 AI", value: "AI" },
];

export function buildJiraLabelOptions(jiraLabels: string[]) {
  const envSeen = new Set(ENVIRONMENT_OPTIONS.map((o) => o.value.toLowerCase()));
  const extraEnvLabels = jiraLabels
    .filter((lbl) => !envSeen.has(lbl.toLowerCase()) && /^(dev|development|staging|stage|uat|prod|production|qa|local|sandbox)/i.test(lbl))
    .map((lbl) => ({ label: `🏷️ ${lbl}`, value: lbl }));
  const environmentOptions = [...ENVIRONMENT_OPTIONS, ...extraEnvLabels];

  const usedInEnvOrBase = new Set([
    ...environmentOptions.map((o) => o.value.toLowerCase()),
    ...BASE_SCOPE_OPTIONS.map((o) => o.value.toLowerCase()).filter(Boolean),
  ]);
  const extraScopeLabels = jiraLabels
    .filter((lbl) => !usedInEnvOrBase.has(lbl.toLowerCase()))
    .map((lbl) => ({ label: `🏷️ ${lbl}`, value: lbl }));
  const scopeOptions = [...BASE_SCOPE_OPTIONS, ...extraScopeLabels];

  return { environmentOptions, scopeOptions };
}

export function PushToJiraModal({
  isOpen,
  onClose,
  devOptions = [],
  defaultAssignee = "",
  defaultModule = "",
  defaultProject: _defaultProject = "",
  defaultEnvironment,
  defaultScope,
  submitting = false,
  hideSaveWithoutPush = false,
  trackerId,
  trackerKind = "jira",
  initialConnected,
  returnUrl = "/bugs",
  onConfirmPush,
  onSaveWithoutPush,
}: PushToJiraModalProps) {
  const [assignee, setAssignee] = useState(() => defaultAssignee || "");
  const [environment, setEnvironment] = useState(
    () => defaultEnvironment || getRememberedJiraEnv(_defaultProject) || "Development",
  );
  const [scope, setScope] = useState(() =>
    defaultScope !== undefined && defaultScope !== ""
      ? defaultScope
      : getRememberedJiraScope(_defaultProject, defaultModule) ||
        (BASE_SCOPE_OPTIONS.some((o) => o.value === defaultModule) ? defaultModule : ""),
  );
  const [jiraMembers, setJiraMembers] = useState<Array<{ label: string; value: string }>>([]);
  const [jiraLabels, setJiraLabels] = useState<string[]>([]);
  const [isJiraConnected, setIsJiraConnected] = useState<boolean | null>(() =>
    initialConnected !== undefined ? initialConnected : null,
  );
  const [connectionError, setConnectionError] = useState<string>("");
  const [loadingMembers, setLoadingMembers] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setLoadingMembers(false);
      setConnectionError("");
      setIsJiraConnected(initialConnected !== undefined ? initialConnected : null);
      return;
    }
    if (defaultEnvironment !== undefined && defaultEnvironment !== "") {
      setEnvironment(defaultEnvironment);
    } else {
      const rememberedEnv = getRememberedJiraEnv(_defaultProject);
      if (rememberedEnv) setEnvironment(rememberedEnv);
    }
    if (defaultScope !== undefined && defaultScope !== "") {
      setScope(defaultScope);
    } else {
      const rememberedScope = getRememberedJiraScope(_defaultProject, defaultModule);
      if (rememberedScope) setScope(rememberedScope);
    }
    if (initialConnected === false) {
      setIsJiraConnected(false);
      setLoadingMembers(false);
      return;
    }
    let active = true;
    const qs = trackerId ? `?trackerId=${trackerId}` : "";
    if (trackerKind !== "jira") {
      setIsJiraConnected(true);
      setLoadingMembers(false);
      fetch(`/api/issue-trackers/jira/labels${qs}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((lj) => {
          if (active && Array.isArray(lj?.data)) setJiraLabels(lj.data);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }

    setLoadingMembers(true);
    fetch(`/api/issue-trackers/jira/members${qs}`)
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.connected === false) {
          setIsJiraConnected(false);
          setConnectionError(json.error || "Jira integration is not connected in this workspace.");
        } else {
          setIsJiraConnected(true);
          if (json.data && Array.isArray(json.data) && json.data.length > 0) {
            setJiraMembers(json.data);
          }
          fetch(`/api/issue-trackers/jira/labels${qs}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((lj) => {
              if (active && Array.isArray(lj?.data)) setJiraLabels(lj.data);
            })
            .catch(() => {});
        }
      })
      .catch((err) => {
        if (active) {
          setIsJiraConnected(false);
          setConnectionError(err instanceof Error ? err.message : "Failed to verify Jira connection.");
        }
      })
      .finally(() => {
        if (active) setLoadingMembers(false);
      });
    return () => {
      active = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, trackerId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const effectiveDevOptions = jiraMembers.length > 0
    ? jiraMembers
    : devOptions.map((dev) => ({
        value: dev.value,
        label: dev.label.startsWith("👤") ? dev.label : `👤 ${dev.label || dev.value}`,
      }));

  const handlePushClick = () => {
    const selected = effectiveDevOptions.find((d) => d.value === assignee);
    const readableName = selected ? selected.label.replace(/^👤\s*/, "") : assignee;
    saveJiraScopeHistory({
      project: _defaultProject,
      module: defaultModule,
      scope,
      environment,
    });
    onConfirmPush({
      assignee,
      assigneeName: readableName,
      environment,
      scope,
    });
  };

  const { environmentOptions, scopeOptions } = buildJiraLabelOptions(jiraLabels);

  const providerLabel = trackerKind === "github" ? "GitHub" : trackerKind.charAt(0).toUpperCase() + trackerKind.slice(1);
  const providerIconKind = (trackerKind || "jira") as ProviderKind;

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 animate-in fade-in duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl border border-slate-100 animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="push-jira-title"
      >
        {/* State 1: Jira Not Connected Alert / Setup Gate */}
        {isJiraConnected === false ? (
          <div>
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-200">
                <WarningCircle size={24} weight="bold" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 id="push-jira-title" className="text-base font-bold text-slate-900 leading-tight">
                  Jira Not Connected
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Connect Jira in Settings (Host URL, Email, and API Token) before pushing tickets.
                </p>
              </div>
            </div>

            <div className="my-4 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 text-xs text-amber-900 space-y-1">
              <div className="font-semibold flex items-center gap-1.5 text-amber-800">
                <GearSix size={14} weight="bold" />
                <span>Integration Setup Required</span>
              </div>
              <p className="text-[11px] text-amber-700 leading-normal">
                {connectionError || "No active Jira integration found in this workspace."}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                Close
              </button>
              {!hideSaveWithoutPush && onSaveWithoutPush && (
                <button
                  type="button"
                  onClick={onSaveWithoutPush}
                  className="w-full sm:w-auto rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 transition"
                >
                  Save in Aksora Only
                </button>
              )}
              <Link
                href={`/settings/integrations?add=jira&returnUrl=${encodeURIComponent(returnUrl)}`}
                onClick={onClose}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white transition shadow-sm text-center"
              >
                <GearSix size={14} weight="bold" />
                <span>Configure Jira</span>
                <ArrowSquareOut size={13} weight="bold" />
              </Link>
            </div>
          </div>
        ) : (
          /* State 2: Normal Confirmation & Options */
          <div>
            {/* Header */}
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100 font-bold text-lg select-none">
                !
              </div>
              <div className="min-w-0 flex-1">
                <h2 id="push-jira-title" className="text-base font-bold text-slate-900 leading-tight">
                  Push to {providerLabel} Confirmation
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Confirm assignee, environment, and scope label before uploading to Jira.
                </p>
              </div>
            </div>

            {/* Form Fields */}
            <div className="space-y-3 mt-4">
              {/* Card 1: Assignee */}
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-3.5">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-800">
                    Select Assignee (optional):
                  </label>
                  {loadingMembers && (
                    <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                      <CircleNotch size={11} className="animate-spin text-blue-600" />
                      Loading Jira team...
                    </span>
                  )}
                </div>
                <CustomSelect
                  value={assignee}
                  onChange={setAssignee}
                  disabled={submitting || loadingMembers}
                  options={[
                    { value: "", label: "Leave Unassigned" },
                    ...effectiveDevOptions.map((dev) => ({ value: dev.value, label: dev.label || dev.value })),
                  ]}
                  className="rounded-xl border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-700"
                />
              </div>

              {/* Card 2: Environment Label */}
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-3.5">
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Select Environment Label:
                </label>
                <CustomSelect
                  value={environment}
                  onChange={setEnvironment}
                  disabled={submitting}
                  options={environmentOptions}
                  className="rounded-xl border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-700"
                />
              </div>

              {/* Card 3: Scope / Domain Label */}
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-3.5">
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Select Scope / Domain Label (optional):
                </label>
                <CustomSelect
                  value={scope}
                  onChange={setScope}
                  disabled={submitting}
                  options={scopeOptions}
                  className="rounded-xl border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-700"
                />
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 mt-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50 shadow-2xs"
                >
                  Cancel
                </button>
                {!hideSaveWithoutPush && onSaveWithoutPush && (
                  <button
                    type="button"
                    onClick={onSaveWithoutPush}
                    disabled={submitting}
                    className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 transition cursor-pointer disabled:opacity-50 shadow-2xs"
                    title="Save bug in Aksora without uploading to Jira"
                  >
                    Save in Aksora
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handlePushClick}
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 sm:px-5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <CircleNotch size={14} className="animate-spin text-white" />
                    <span>Pushing to {providerLabel}...</span>
                  </>
                ) : !assignee ? (
                  <>
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-xs bg-white">
                      <ProviderLogo kind={providerIconKind} size={12} />
                    </span>
                    <span>Push without Assignee</span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-xs bg-white">
                      <ProviderLogo kind={providerIconKind} size={12} />
                    </span>
                    <span>Push to {providerLabel}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : null;
}
