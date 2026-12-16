"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowSquareOut, Ticket, Check, ArrowsClockwise, CircleNotch } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { PushToJiraModal } from "./push-to-jira-modal";
import { cn } from "@/lib/utils";
import { UI_FLAGS } from "@/lib/ui-feature-flags";

interface TrackerOption {
  id: number;
  name: string;
  kind: string;
  enabled: boolean;
}

export interface BugTicketButtonProps {
  bugId: number | string;
  externalTicket?: unknown;
  defaultAssignee?: string;
  defaultModule?: string;
  defaultProject?: string;
  devOptions?: Array<{ label: string; value: string }>;
  size?: "sm" | "md";
  layout?: "inline" | "sidebar";
  autoSync?: boolean;
  onTicketCreated?: (ticket: string) => void;
}

export function BugTicketButton({
  bugId,
  externalTicket,
  defaultAssignee = "",
  defaultModule = "",
  defaultProject = "",
  devOptions = [],
  size: _size = "md",
  layout = "inline",
  autoSync = false,
  onTicketCreated,
}: BugTicketButtonProps) {
  const router = useRouter();
  const [linked, setLinked] = useState(String(externalTicket ?? "").trim());
  const [open, setOpen] = useState(false);
  const [jiraConnected, setJiraConnected] = useState<boolean | undefined>(undefined);
  const [trackers, setTrackers] = useState<TrackerOption[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [jiraStatus, setJiraStatus] = useState<string | null>(null);
  const [syncMissing, setSyncMissing] = useState(false);
  const autoSyncedKeyRef = useRef<string>("");

  useEffect(() => {
    setLinked(String(externalTicket ?? "").trim());
    setJiraStatus(null);
    setSyncMissing(false);
  }, [externalTicket]);

  const syncStatus = useCallback(async (silent: boolean) => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/bugs/${bugId}/ticket/sync`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(json.error || "Failed to sync status.");
        if (/404|not found|does not exist/i.test(msg)) {
          setSyncMissing(true);
        }
        if (!silent) throw new Error(msg);
        return;
      }
      setSyncMissing(false);
      if (json.data?.statusName) {
        setJiraStatus(String(json.data.statusName));
      }
      if (json.data?.changed) {
        const parts: string[] = [];
        if (json.data.statusChanged && json.data.newStatus) {
          parts.push(`status -> "${json.data.newStatus}"`);
        }
        if (json.data.devChanged && json.data.suggestedDev) {
          parts.push(`dev -> "${json.data.suggestedDev}"`);
        }
        if (json.data.priorityChanged && json.data.priority) {
          parts.push(`priority -> "${json.data.priority}"`);
        }
        if (json.data.titleChanged) {
          parts.push("title updated");
        }
        const summary = parts.length > 0 ? parts.join(", ") : `Bug updated from ${json.data.trackerKind || "tracker"}`;
        toast(`Synced (${json.data.statusName}): ${summary}.`, "success");
        router.refresh();
      } else if (!silent) {
        toast(`Jira status: "${json.data?.statusName || "up to date"}". Already in sync.`, "info");
        router.refresh();
      }
    } catch (err) {
      if (!silent) {
        toast(err instanceof Error ? err.message : "Failed to sync status.", "error");
      }
    } finally {
      setSyncing(false);
    }
  }, [bugId, router]);

  useEffect(() => {
    if (!autoSync || !linked) return;
    const key = `${bugId}:${linked}`;
    if (autoSyncedKeyRef.current === key) return;
    autoSyncedKeyRef.current = key;
    void syncStatus(true);
  }, [autoSync, bugId, linked, syncStatus]);

  const handleSyncStatus = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    await syncStatus(false);
  };

  const loadTrackers = async (): Promise<TrackerOption[]> => {
    if (trackers) return trackers;
    try {
      const res = await fetch("/api/issue-trackers");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to load trackers.");
      const enabled = (json.data as TrackerOption[]).filter((t) => t.enabled);
      setTrackers(enabled);
      return enabled;
    } catch (err) {
      setTrackers([]);
      toast(err instanceof Error ? err.message : "Failed to load trackers.", "error");
      return [];
    }
  };

  const handleOpenClick = async (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const list = await loadTrackers();
    const activeTracker = list.find((t) => t.kind === "jira") || list[0];
    setJiraConnected(Boolean(activeTracker));
    if (!activeTracker) {
      toast("No issue tracker connected.", "error");
      return;
    }
    await handleConfirmPush({
      assignee: "",
      assigneeName: defaultAssignee || "",
      environment: "Development",
      scope: "",
    });
  };

  const handleConfirmPush = async (config: { assignee: string; assigneeName?: string; environment: string; scope: string }) => {
    const list = await loadTrackers();
    const jira = list.find((t) => t.kind === "jira") || list[0];
    if (!jira) {
      toast("No issue tracker connected.", "error");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch(`/api/bugs/${bugId}/ticket`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trackerId: jira.id,
          assignee: config.assignee,
          assigneeName: config.assigneeName,
          environment: config.environment,
          scope: config.scope,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to create ticket.");
      const newTicket = json.data.externalTicket || json.data.key || "";
      setLinked(newTicket);
      setOpen(false);
      onTicketCreated?.(newTicket);
      toast(`Ticket ${json.data.key} created and pushed to Jira!`, "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to create ticket.", "error");
    } finally {
      setCreating(false);
    }
  };

  const isUrl = /^https?:\/\//i.test(linked);
  const matchKey = linked.match(/([A-Z0-9]+-\d+)/i);
  const displayKey = matchKey ? matchKey[1].toUpperCase() : (isUrl ? linked.split("/").pop() : linked);

  return (
    <>
      {layout === "sidebar" ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-gray-500">
              Jira Ticket
            </span>
            {linked && syncMissing && (
              <span
                className="inline-flex items-center rounded-sm border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                title="Ticket may have been deleted or moved in Jira"
              >
                Missing in Jira
              </span>
            )}
            {linked && !syncMissing && jiraStatus && (
              <span className="inline-flex items-center rounded-sm border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                {jiraStatus}
              </span>
            )}
          </div>
          {linked ? (
            <div className="flex items-center gap-2">
              {isUrl ? (
                <a
                  href={linked}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex flex-1 items-center justify-between gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 hover:text-emerald-900 shadow-2xs"
                  title={`View ${displayKey} in Jira`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Check size={13} weight="bold" className="shrink-0 text-emerald-600" />
                    <span className="truncate">Pushed ({displayKey})</span>
                  </span>
                  <ArrowSquareOut size={12} weight="bold" className="shrink-0 text-emerald-600/70" />
                </a>
              ) : (
                <span
                  className="inline-flex flex-1 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 shadow-2xs"
                  title={`Jira Ticket: ${displayKey}`}
                >
                  <Check size={13} weight="bold" className="shrink-0 text-emerald-600" />
                  <span className="truncate">Pushed ({displayKey})</span>
                </span>
              )}
              <button
                type="button"
                onClick={handleSyncStatus}
                disabled={syncing}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer shadow-2xs disabled:opacity-50"
                title="Sync status from Jira"
              >
                <ArrowsClockwise size={12} weight="bold" className={cn("text-slate-500", syncing && "animate-spin text-blue-600")} />
                <span>Sync</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleOpenClick}
              disabled={creating}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 hover:text-gray-900 cursor-pointer shadow-2xs disabled:cursor-not-allowed disabled:opacity-60"
              title="Create Jira ticket"
            >
              {creating ? (
                <>
                  <CircleNotch size={14} weight="bold" className="animate-spin text-blue-600" />
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <Ticket size={14} weight="bold" className="text-gray-500" />
                  <span>Create Jira ticket</span>
                </>
              )}
            </button>
          )}
        </div>
      ) : linked ? (
        <div className="flex flex-col items-start gap-1">
          {isUrl ? (
            <a
              href={linked}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 hover:text-emerald-900 shadow-2xs whitespace-nowrap"
              title={`View ${displayKey} in Jira`}
            >
              <Check size={13} weight="bold" className="text-emerald-600" />
              <span>Pushed ({displayKey})</span>
              <ArrowSquareOut size={12} weight="bold" className="text-emerald-600/70" />
            </a>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 shadow-2xs whitespace-nowrap"
              title={`Jira Ticket: ${displayKey}`}
            >
              <Check size={13} weight="bold" className="text-emerald-600" />
              <span>Pushed ({displayKey})</span>
            </span>
          )}

          {UI_FLAGS.BUG_TABLE_INLINE_JIRA_SYNC && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleSyncStatus}
                disabled={syncing}
                className="inline-flex items-center gap-1 rounded-sm border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer shadow-2xs disabled:opacity-50 whitespace-nowrap"
                title="Sync status from Jira"
              >
                <ArrowsClockwise size={11} weight="bold" className={cn("text-slate-500", syncing && "animate-spin text-blue-600")} />
                <span>{jiraStatus ? `Sync · ${jiraStatus}` : "Sync"}</span>
              </button>
              {syncMissing && (
                <span
                  className="inline-flex items-center rounded-sm border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 whitespace-nowrap"
                  title="Ticket may have been deleted or moved in Jira"
                >
                  Missing in Jira
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={handleOpenClick}
          disabled={creating}
          className="inline-flex items-center gap-1.5 rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 cursor-pointer shadow-2xs whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60"
          title="Create Jira ticket"
        >
          {creating ? (
            <>
              <CircleNotch size={14} weight="bold" className="animate-spin text-blue-600" />
              <span>Creating...</span>
            </>
          ) : (
            <>
              <Ticket size={14} weight="bold" className="text-gray-500" />
              <span>Create ticket</span>
            </>
          )}
        </button>
      )}

      <PushToJiraModal
        isOpen={open}
        onClose={() => setOpen(false)}
        devOptions={devOptions}
        defaultAssignee={defaultAssignee}
        defaultModule={defaultModule}
        defaultProject={defaultProject}
        submitting={creating}
        hideSaveWithoutPush={true}
        trackerId={(trackers?.find((t) => t.kind === "jira") || trackers?.[0])?.id}
        trackerKind={(trackers?.find((t) => t.kind === "jira") || trackers?.[0])?.kind}
        initialConnected={jiraConnected}
        returnUrl={`/bugs?view=${bugId}`}
        onConfirmPush={handleConfirmPush}
      />
    </>
  );
}
