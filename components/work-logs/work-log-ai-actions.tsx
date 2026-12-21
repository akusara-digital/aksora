"use client";

import { useEffect, useState } from "react";
import { cn, formatDuration } from "@/lib/utils";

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
  return (
    <div className="flex items-center gap-2 shrink-0">
      {actionButtons}
    </div>
  );
}
