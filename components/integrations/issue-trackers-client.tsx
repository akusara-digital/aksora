"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Trash,
  PlugsConnected,
  CheckCircle,
  ArrowLeft,
  ArrowSquareOut,
  ArrowsClockwise,
  Check,
  Key,
} from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { InlineAlert } from "@/components/ui/inline-alert";
import {
  KIND_FIELDS,
  KIND_GUIDE,
  KIND_LABEL,
  SECRET_HINT,
  SECRET_LABEL,
  getDefaultTrackerName,
  type IssueTrackerItem,
  type TrackerKind,
} from "@/components/integrations/tracker-form-modal";
import { FieldHelpTooltip } from "@/components/integrations/field-help-tooltip";
import { ProviderLogo } from "@/components/integrations/provider-logo";
import { SicmundusSettingsCard } from "@/components/integrations/sicmundus-settings-card";
import { getStoredSicmundusCreds } from "@/lib/sicmundus-client";

type IntegrationProvider = TrackerKind | "sicmundus";
const PROVIDERS: IntegrationProvider[] = ["sicmundus", "jira", "trello", "lark", "github"];
const PROVIDER_LABEL: Record<IntegrationProvider, string> = {
  sicmundus: "Sicmundus",
  ...KIND_LABEL,
};

const inputClass =
  "w-full h-9 border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

export function IssueTrackersClient({ canManage }: { canManage: boolean }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const rawReturnUrl = searchParams.get("returnUrl");
  const returnUrl =
    rawReturnUrl &&
    rawReturnUrl.startsWith("/") &&
    !rawReturnUrl.startsWith("//") &&
    !rawReturnUrl.startsWith("/settings/integrations")
      ? rawReturnUrl
      : null;
  const autoAddKind = searchParams.get("add") as IntegrationProvider | null;

  const [selectedKind, setSelectedKind] = useState<IntegrationProvider>(
    autoAddKind && PROVIDERS.includes(autoAddKind) ? autoAddKind : "sicmundus",
  );
  const [sicmundusConnected, setSicmundusConnected] = useState(false);
  const [trackers, setTrackers] = useState<IssueTrackerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<Record<string, string>>({});
  const [secret, setSecret] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<IssueTrackerItem | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/issue-trackers");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to load trackers.");
      setTrackers(json.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load trackers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    setSicmundusConnected(Boolean(getStoredSicmundusCreds()?.validated));
  }, []);

  const currentTracker = selectedKind === "sicmundus" ? null : trackers.find((t) => t.kind === selectedKind) ?? null;

  useEffect(() => {
    if (selectedKind === "sicmundus") return;
    setConfig(currentTracker?.config ?? (selectedKind === "jira" ? { issueType: "Bug" } : {}));
    setSecret("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKind, currentTracker?.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || selectedKind === "sicmundus") return;
    setSaving(true);
    setError(null);
    try {
      const effectiveConfig = selectedKind === "jira" ? { issueType: "Bug", ...config } : config;
      const effectiveName = currentTracker?.name || getDefaultTrackerName(selectedKind, effectiveConfig);
      const body = currentTracker
        ? { name: effectiveName, config: effectiveConfig, ...(secret.trim() ? { secret } : {}) }
        : { kind: selectedKind, name: effectiveName, config: effectiveConfig, secret };
      const res = await fetch(
        currentTracker ? `/api/issue-trackers/${currentTracker.id}` : "/api/issue-trackers",
        {
          method: currentTracker ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to save tracker.");
      setSecret("");
      toast(
        `${KIND_LABEL[selectedKind]} saved`,
        "success",
        returnUrl
          ? {
              actionLabel: "Return back",
              duration: 8000,
              onAction: () => router.push(returnUrl),
            }
          : undefined,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save tracker.");
    } finally {
      setSaving(false);
    }
  };

  const runTest = async (tracker: IssueTrackerItem) => {
    setTesting(true);
    try {
      const res = await fetch(`/api/issue-trackers/${tracker.id}/test`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Connection test failed.");
      toast(json.data?.message || "Connection works", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Connection test failed.", "error");
    } finally {
      setTesting(false);
    }
  };

  const toggleEnabled = async (tracker: IssueTrackerItem) => {
    setToggling(true);
    try {
      const res = await fetch(`/api/issue-trackers/${tracker.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !tracker.enabled }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Failed to update tracker.");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to update tracker.", "error");
    } finally {
      setToggling(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/issue-trackers/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Failed to delete tracker.");
      toast("Tracker removed", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to delete tracker.", "error");
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="w-full space-y-6">
      {returnUrl && (
        <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/80 p-4 text-xs shadow-2xs">
          <div className="flex items-center gap-2.5 text-blue-900">
            <PlugsConnected size={18} weight="bold" className="text-blue-600 shrink-0" />
            <span>
              You were redirected here to configure an integration. After saving, you can return to where you left off.
            </span>
          </div>
          <button
            type="button"
            onClick={() => router.push(returnUrl)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-bold text-blue-700 hover:bg-blue-100 transition shrink-0 cursor-pointer"
          >
            <ArrowLeft size={13} weight="bold" />
            <span>Return back</span>
          </button>
        </div>
      )}

      {!canManage && <InlineAlert variant="info" message="Only workspace admins and PMs can add or change trackers." />}
      {error && <InlineAlert variant="error" message={error} />}

      {/* Provider Selector Grid (matching AI & Models) */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">Configure Tracker</h2>
          <span className="text-xs text-slate-400">Select an integration to connect</span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {PROVIDERS.map((kind) => {
            const tracker = kind === "sicmundus" ? null : trackers.find((t) => t.kind === kind);
            const isSelected = selectedKind === kind;
            const isActive = kind === "sicmundus" ? sicmundusConnected : Boolean(tracker?.enabled);
            const isConfigured = kind === "sicmundus" ? sicmundusConnected : Boolean(tracker);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => setSelectedKind(kind)}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  isSelected
                    ? "border-blue-600 bg-blue-50/40 ring-1 ring-blue-600"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center gap-2">
                  <ProviderLogo kind={kind} size={18} />
                  <span className="text-xs font-bold text-slate-900">{PROVIDER_LABEL[kind]}</span>
                </div>
                <span
                  className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${
                    isActive ? "text-emerald-600" : isConfigured ? "text-amber-600" : "text-slate-400"
                  }`}
                >
                  {isActive && <Check size={11} weight="bold" />}
                  {isActive ? "Active" : isConfigured ? "Disabled" : "Not configured"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Inline Provider Config Card */}
        {selectedKind === "sicmundus" ? (
          <div className="mt-4">
            <SicmundusSettingsCard />
          </div>
        ) : loading ? (
          <div className="h-48 animate-pulse rounded-xl bg-slate-100" />
        ) : (
          <form onSubmit={handleSave} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <ProviderLogo kind={selectedKind} size={20} />
                  <h3 className="text-sm font-bold text-slate-900">{KIND_LABEL[selectedKind]}</h3>
                  {currentTracker && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        currentTracker.enabled
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-600 border border-slate-200"
                      }`}
                    >
                      {currentTracker.enabled ? "Active" : "Disabled"}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{KIND_GUIDE[selectedKind].summary}</span>
                  <a
                    href={KIND_GUIDE[selectedKind].docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                  >
                    {KIND_GUIDE[selectedKind].docsLabel}
                    <ArrowSquareOut size={12} weight="bold" />
                  </a>
                </div>
              </div>

              {currentTracker?.hasSecret && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">
                  <Key size={12} weight="bold" />
                  Token Saved
                </span>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {KIND_FIELDS[selectedKind].map((field) => (
                <div key={field.key}>
                  <label htmlFor={`inline-${selectedKind}-${field.key}`} className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <span>{field.label}</span>
                    <FieldHelpTooltip text={field.hint} />
                  </label>
                  <input
                    id={`inline-${selectedKind}-${field.key}`}
                    required={field.required !== false}
                    disabled={!canManage}
                    value={config[field.key] ?? ""}
                    onChange={(e) => setConfig((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    onBlur={(e) => {
                      if (!field.normalize) return;
                      const normalized = field.normalize(e.target.value);
                      if (normalized !== e.target.value) {
                        setConfig((prev) => ({ ...prev, [field.key]: normalized }));
                      }
                    }}
                    placeholder={field.placeholder}
                    className={inputClass}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">{field.hint}</p>
                </div>
              ))}

              <div>
                <label htmlFor={`inline-${selectedKind}-secret`} className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <span>{SECRET_LABEL[selectedKind]}</span>
                  <FieldHelpTooltip text={SECRET_HINT[selectedKind]} />
                </label>
                <input
                  id={`inline-${selectedKind}-secret`}
                  type="password"
                  autoComplete="off"
                  required={!currentTracker}
                  disabled={!canManage}
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={currentTracker ? "Leave empty to keep saved token" : "Paste token here"}
                  className={inputClass}
                />
                <p className="mt-1 text-[11px] text-slate-500">Stored encrypted.</p>
              </div>
            </div>

            {canManage && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <div>
                  {currentTracker && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(currentTracker)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                    >
                      <Trash size={14} weight="bold" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {currentTracker && (
                    <>
                      <button
                        type="button"
                        onClick={() => runTest(currentTracker)}
                        disabled={testing}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <ArrowsClockwise size={14} weight="bold" className={testing ? "animate-spin" : ""} />
                        Test Connection
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleEnabled(currentTracker)}
                        disabled={toggling}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold disabled:opacity-50 cursor-pointer ${
                          currentTracker.enabled
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <CheckCircle size={14} weight="bold" />
                        {currentTracker.enabled ? "Active" : "Enable"}
                      </button>
                    </>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? "Saving..." : currentTracker ? "Save Changes" : `Connect ${KIND_LABEL[selectedKind]}`}
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete tracker"
        message={`Delete "${deleteTarget?.name}"? Tickets already created stay in the tracker.`}
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
