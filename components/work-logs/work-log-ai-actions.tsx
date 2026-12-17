"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { cn, formatDuration } from "@/lib/utils";
import { isAiConfigured, getActiveAiCredentials } from "@/lib/ai-keys";
import { WorkLogTimesheetAuditModal } from "./work-log-timesheet-audit-modal";
import { WorkLogFillGapModal } from "./work-log-fill-gap-modal";
import { WorkLogToolsMenu } from "./work-log-tools-menu";
import { getSicmundusAuthPayload } from "@/lib/sicmundus-client";

const WORK_LOG_STATUS_EVENT = "aksora:work-log-status-refresh";

export function WorkLogTodayGoalPill() {
  const [todayMinutes, setTodayMinutes] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const fetchStatus = async () => {
      try {
        const res = await fetch("/api/dashboard/timesheet-status");
        if (res.ok && active) {
          const json = await res.json();
          setTodayMinutes(json.data?.todayMinutes ?? 0);
        }
      } catch {
        // Non-blocking
      }
    };
    fetchStatus();
    window.addEventListener(WORK_LOG_STATUS_EVENT, fetchStatus);
    return () => {
      active = false;
      window.removeEventListener(WORK_LOG_STATUS_EVENT, fetchStatus);
    };
  }, []);

  if (todayMinutes === null) return null;

  const todayFormatted = todayMinutes > 0 ? formatDuration(todayMinutes) : "0h";
  const isTodayTargetMet = todayMinutes >= 480;
  const remainingMinutes = Math.max(0, 480 - todayMinutes);
  const todayRemainingFormatted = remainingMinutes > 0 ? formatDuration(remainingMinutes) : "0m";

  return (
    <div
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition shrink-0 shadow-2xs select-none",
        isTodayTargetMet
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-amber-200 bg-amber-50 text-amber-800"
      )}
      title={`Today: ${todayFormatted} recorded. Daily minimum target is 8 hours.`}
    >
      {isTodayTargetMet ? (
        <span>Today: <strong>{todayFormatted}</strong> / 8h (Goal met)</span>
      ) : (
        <span>Today: <strong>{todayFormatted}</strong> / 8h ({todayRemainingFormatted} remaining)</span>
      )}
    </div>
  );
}

export interface WorkLogAiActionsProps {
  actionButtons?: React.ReactNode;
}

export function WorkLogAiActions({ actionButtons }: WorkLogAiActionsProps = {}) {
  const router = useRouter();

  // Modals state
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [isFillGapOpen, setIsFillGapOpen] = useState(false);

  // Today's summary state
  const [todayMinutes, setTodayMinutes] = useState<number | null>(null);
  const [syncingSicmundus, setSyncingSicmundus] = useState(false);
  const [activeModel, setActiveModel] = useState<string>("");

  const fetchTodayStatus = async () => {
    window.dispatchEvent(new Event(WORK_LOG_STATUS_EVENT));
    try {
      const res = await fetch("/api/dashboard/timesheet-status");
      if (res.ok) {
        const json = await res.json();
        setTodayMinutes(json.data?.todayMinutes ?? 0);
      }
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    fetchTodayStatus();
    if (isAiConfigured()) {
      const creds = getActiveAiCredentials();
      setActiveModel(creds.model || "Active AI");
    }
  }, []);

  const handleSyncSicmundus = async () => {
    setSyncingSicmundus(true);
    try {
      const authPayload = getSicmundusAuthPayload();
      const res = await fetch("/api/work-logs/sync-sicmundus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(authPayload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to sync with Sicmundus");
      }
      toast(json.message || "Sicmundus sync completed successfully!", "success");
      fetchTodayStatus();
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to sync with Sicmundus", "error");
    } finally {
      setSyncingSicmundus(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2 shrink-0">
        {/* Unified Tools Dropdown Menu */}
        <WorkLogToolsMenu
          onOpenAudit={() => setIsAuditOpen(true)}
          onSyncSicmundus={handleSyncSicmundus}
          syncingSicmundus={syncingSicmundus}
          activeModel={activeModel}
        />
        {actionButtons}
      </div>

      {/* Monthly Timesheet Audit */}
      <WorkLogTimesheetAuditModal
        isOpen={isAuditOpen}
        onClose={() => {
          setIsAuditOpen(false);
          fetchTodayStatus();
        }}
      />

      {/* Fill Today's Gap */}
      <WorkLogFillGapModal
        isOpen={isFillGapOpen}
        onClose={() => {
          setIsFillGapOpen(false);
          fetchTodayStatus();
        }}
        date={new Date().toISOString().slice(0, 10)}
        currentMinutes={todayMinutes ?? 0}
      />
    </>
  );
}
