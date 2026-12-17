"use client";

import { useState } from "react";
import { Clock } from "@phosphor-icons/react";
import { cn, decomposeDuration, composeDuration, formatDuration } from "@/lib/utils";

export interface DurationInputProps {
  name?: string;
  value?: number | string;
  onChange?: (totalMinutes: number) => void;
  disabled?: boolean;
  error?: boolean;
  className?: string;
}

export function DurationInput({
  name,
  value,
  onChange,
  disabled,
  error,
  className,
}: DurationInputProps) {
  const [prevValue, setPrevValue] = useState(value);
  const initial = decomposeDuration(value);
  const [hoursDraft, setHoursDraft] = useState<string>(
    initial.hours > 0 ? String(initial.hours) : initial.totalMinutes > 0 ? "0" : ""
  );
  const [minutesDraft, setMinutesDraft] = useState<string>(
    initial.minutes > 0 ? String(initial.minutes) : initial.totalMinutes > 0 ? "0" : ""
  );

  // Sync state if external value changes (e.g. row loaded or start/end time changed)
  if (value !== prevValue) {
    setPrevValue(value);
    const dec = decomposeDuration(value);
    setHoursDraft(dec.hours > 0 ? String(dec.hours) : dec.totalMinutes > 0 ? "0" : "");
    setMinutesDraft(dec.minutes > 0 ? String(dec.minutes) : dec.totalMinutes > 0 ? "0" : "");
  }

  const currentTotal = composeDuration(hoursDraft, minutesDraft);

  const handleHoursChange = (val: string) => {
    setHoursDraft(val);
    const newTotal = composeDuration(val, minutesDraft);
    onChange?.(newTotal);
  };

  const handleMinutesChange = (val: string) => {
    setMinutesDraft(val);
    const newTotal = composeDuration(hoursDraft, val);
    onChange?.(newTotal);
  };

  return (
    <div className={cn("space-y-2", className)}>
      {name && (
        <input
          type="hidden"
          name={name}
          value={currentTotal > 0 ? String(currentTotal) : ""}
        />
      )}

      {/* Dual Inputs: Hours and Minutes */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Hours
          </span>
          <div className="relative flex items-center">
            <input
              type="number"
              min="0"
              step="1"
              disabled={disabled}
              placeholder="0"
              value={hoursDraft}
              onChange={(e) => handleHoursChange(e.target.value)}
              className={cn(
                "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 pr-10 outline-none transition-[border-color,box-shadow,background-color] hover:border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:border-blue-200/80 disabled:bg-blue-50/60 disabled:text-blue-900 disabled:cursor-default dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100",
                error && "border-rose-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/15"
              )}
            />
            <span className="pointer-events-none absolute right-3 text-xs font-semibold text-slate-400 dark:text-zinc-500">
              hrs
            </span>
          </div>
        </div>

        <div>
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Minutes
          </span>
          <div className="relative flex items-center">
            <input
              type="number"
              min="0"
              max="59"
              step="1"
              disabled={disabled}
              placeholder="0"
              value={minutesDraft}
              onChange={(e) => handleMinutesChange(e.target.value)}
              className={cn(
                "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 pr-11 outline-none transition-[border-color,box-shadow,background-color] hover:border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:border-blue-200/80 disabled:bg-blue-50/60 disabled:text-blue-900 disabled:cursor-default dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100",
                error && "border-rose-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/15"
              )}
            />
            <span className="pointer-events-none absolute right-3 text-xs font-semibold text-slate-400 dark:text-zinc-500">
              min
            </span>
          </div>
        </div>
      </div>

      {/* Live Converter Result Indicator */}
      <div className="flex items-center justify-between border-t border-slate-200/70 pt-1.5 text-[11px] dark:border-zinc-800">
        <div className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
          <Clock size={13} weight="bold" className="text-amber-500" />
          <span className="font-medium text-slate-500 dark:text-zinc-400">Total:</span>
          <span className="font-bold text-amber-600 dark:text-amber-400">
            {currentTotal > 0 ? `${currentTotal} min` : "0 min"}
          </span>
          {currentTotal > 0 && (
            <span className="text-slate-400 dark:text-zinc-500">({formatDuration(currentTotal)})</span>
          )}
        </div>
      </div>
    </div>
  );
}
