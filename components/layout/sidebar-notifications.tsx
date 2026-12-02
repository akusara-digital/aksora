"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Checks, X, WarningCircle, ClockCountdown, At } from "@phosphor-icons/react";
import { usePortalDropdown } from "@/hooks/use-portal-dropdown";

type Notification = {
  id: string;
  type: "overdue" | "deadline" | "mention";
  title: string;
  detail: string;
  href: string;
};

export function NotificationPanel({
  onClose,
  anchorRef,
}: {
  onClose: () => void;
  anchorRef?: RefObject<HTMLDivElement | null>;
}) {
  const [notifs, setNotifs] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const { menuRef, ready, portalStyle } = usePortalDropdown({
    isOpen: true,
    onOpenChange: (next) => {
      if (!next) onClose();
    },
    align: "right",
    width: 320,
    estHeight: 320,
    anchorRef,
  });

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((d) => {
        setNotifs(d.notifications || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const visibleNotifs = notifs.filter((n) => !dismissed.has(n.id));
  const mentionNotifs = visibleNotifs.filter((n) => n.type === "mention");
  const overdueNotifs = visibleNotifs.filter((n) => n.type === "overdue");
  const deadlineNotifs = visibleNotifs.filter((n) => n.type === "deadline");

  const handleDismiss = (id: string) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleDismissAll = () => {
    setDismissed(new Set(notifs.map((n) => n.id)));
  };

  if (!ready) return null;

  return createPortal(
    <div
      ref={menuRef}
      style={portalStyle}
      className="w-80 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
        <p className="text-[11px] font-black uppercase tracking-widest text-slate-700">Notifications</p>
        <div className="flex items-center gap-2">
          {visibleNotifs.length > 0 && (
            <button
              onClick={handleDismissAll}
              className="text-[11px] font-medium text-sky-600 transition hover:text-sky-800"
            >
              Dismiss all
            </button>
          )}
          <button onClick={onClose} aria-label="Close notifications" className="text-slate-400 transition hover:text-slate-700">
            <X size={14} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </div>

      {loading && <div className="px-4 py-6 text-center text-xs text-slate-400">Loading...</div>}

      {!loading && visibleNotifs.length === 0 && (
        <div className="px-4 py-6 text-center">
          <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center bg-emerald-50 text-emerald-500">
            <Checks size={18} weight="bold" />
          </div>
          <p className="text-xs font-medium text-slate-700">All clear!</p>
          <p className="mt-0.5 text-[11px] text-slate-400">No pending alerts right now.</p>
        </div>
      )}

      {!loading && visibleNotifs.length > 0 && (
        <div className="max-h-72 overflow-y-auto">
          {[
            {
              key: "mentions",
              label: `Mentions (${mentionNotifs.length})`,
              headerClass: "text-blue-600",
              badgeClass: "bg-blue-100 text-blue-600",
              icon: <At size={12} weight="bold" />,
              items: mentionNotifs,
            },
            {
              key: "overdue",
              label: `Overdue (${overdueNotifs.length})`,
              headerClass: "text-rose-600",
              badgeClass: "bg-rose-100 text-rose-600",
              icon: <WarningCircle size={12} weight="bold" />,
              items: overdueNotifs,
            },
            {
              key: "deadline",
              label: `Upcoming (${deadlineNotifs.length})`,
              headerClass: "text-amber-600",
              badgeClass: "bg-amber-100 text-amber-600",
              icon: <ClockCountdown size={12} weight="bold" />,
              items: deadlineNotifs,
            },
          ].map(
            (section) =>
              section.items.length > 0 && (
                <div key={section.key}>
                  <div className="sticky top-0 border-b border-slate-100 bg-white px-4 py-1.5">
                    <span className={`text-[10px] font-black uppercase tracking-widest ${section.headerClass}`}>
                      {section.label}
                    </span>
                  </div>
                  {section.items.map((n) => (
                    <div key={n.id} className="group flex items-start gap-2.5 px-4 py-2.5 transition hover:bg-slate-50">
                      <Link href={n.href} onClick={onClose} className="flex min-w-0 flex-1 items-start gap-2.5">
                        <div className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center ${section.badgeClass}`}>
                          {section.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold leading-snug text-slate-800">{n.title}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">{n.detail}</p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDismiss(n.id)}
                        className="shrink-0 p-0.5 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:text-slate-500"
                        title="Dismiss"
                      >
                        <X size={11} weight="bold" />
                      </button>
                    </div>
                  ))}
                </div>
              ),
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
