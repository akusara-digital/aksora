import { cn, formatDisplayText } from "@/lib/utils";

const toneMap = {
  critical: "text-red-600",
  high: "text-orange-600",
  medium: "text-yellow-700",
  low: "text-sky-600",
  P0: "text-red-600",
  P1: "text-orange-600",
  P2: "text-yellow-700",
  P3: "text-sky-600",
  open: "text-red-600",
  backlog: "text-slate-600",
  Backlog: "text-slate-600",
  in_progress: "text-blue-600",
  "in progress": "text-blue-600",
  need_to_test: "text-orange-600",
  "Need to Test": "text-orange-600",
  hold: "text-purple-600",
  "On Hold": "text-purple-600",
  on_hold: "text-purple-600",
  ready_to_retest: "text-violet-600",
  closed: "text-emerald-600",
  rejected: "text-gray-500",
  todo: "text-amber-700",
  "To Do": "text-amber-700",
  doing: "text-blue-600",
  done: "text-emerald-600",
  deferred: "text-gray-500",
  draft: "text-gray-500",
  planning: "text-indigo-600",
  active: "text-blue-600",
  completed: "text-emerald-600",
  Completed: "text-emerald-600",
  cancelled: "text-gray-500",
  obsolete: "text-gray-500",
  Passed: "text-emerald-600",
  Success: "text-emerald-600",
  Failed: "text-red-600",
  Blocked: "text-yellow-700",
  Pending: "text-gray-500",
  pass: "text-emerald-600",
  fail: "text-red-600",
  blocked: "text-yellow-700",
  success: "text-emerald-600",
  failed: "text-red-600",
  rollback: "text-rose-600",
  Rollback: "text-rose-600",
  "In Progress": "text-amber-600",
  production: "text-red-600",
  Production: "text-red-600",
  staging: "text-violet-600",
  Staging: "text-violet-600",
  development: "text-sky-600",
  Development: "text-sky-600",
  uat: "text-teal-600",
  UAT: "text-teal-600",
  "Happy Case": "text-teal-600",
  "Unhappy Case": "text-rose-600",
  Positive: "text-teal-600",
  Negative: "text-rose-600",
  available: "text-emerald-600",
  busy: "text-orange-600",
  on_leave: "text-gray-500",
  admin: "text-purple-600",
  user: "text-gray-500",
  "Product Manager": "text-indigo-600",
  "Project Manager": "text-indigo-600",
  "System Analyst": "text-cyan-600",
  "UI/UX Designer": "text-pink-600",
  "Frontend Developer": "text-blue-600",
  "Backend Developer": "text-blue-700",
  "Fullstack Developer": "text-blue-600",
  "AI Engineer": "text-fuchsia-600",
  "Mobile Developer": "text-sky-600",
  "QA Engineer": "text-teal-600",
  "QA Automation Engineer": "text-teal-700",
  "DevOps Engineer": "text-gray-600",
  "Security Engineer": "text-red-600",
  "Database Administrator": "text-amber-600",
  "Software Architect": "text-violet-600",
} as const;

export const PILL_STATUS_STYLES: Record<string, string> = {
  Passed: "bg-emerald-50 text-emerald-800 border-emerald-300",
  Failed: "bg-rose-50 text-rose-800 border-rose-300",
  Blocked: "bg-amber-50 text-amber-800 border-amber-300",
  Pending: "bg-slate-100 text-slate-700 border-slate-300",
  "Not Yet Started": "bg-slate-100 text-slate-700 border-slate-300",
};

export const PILL_PRIORITY_STYLES: Record<string, string> = {
  Critical: "bg-rose-100 text-rose-800 border-rose-200",
  High: "bg-orange-100 text-orange-800 border-orange-200",
  Medium: "bg-blue-100 text-blue-800 border-blue-200",
  Low: "bg-gray-100 text-gray-700 border-gray-200",
  P0: "bg-rose-100 text-rose-800 border-rose-200",
  P1: "bg-orange-100 text-orange-800 border-orange-200",
  P2: "bg-blue-100 text-blue-800 border-blue-200",
  P3: "bg-gray-100 text-gray-700 border-gray-200",
};

export function Badge({ value, displayValue, className }: { value: string; displayValue?: string; className?: string }) {
  const raw = String(value || "");
  const safeValue = (raw === "undefined" || raw === "UNDEFINED" || raw === "null") ? "" : raw;
  if (!safeValue && !displayValue) return null;
  return (
    <span
      className={cn(
        "inline-flex text-[11px] font-semibold uppercase tracking-wide",
        toneMap[safeValue as keyof typeof toneMap] ?? "text-gray-500",
        className,
      )}
    >
      {displayValue ?? formatDisplayText(safeValue)}
    </span>
  );
}
