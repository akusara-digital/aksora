"use client";

import { ArrowUp } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export interface QaChatNavItem {
  id: number;
  label: string;
}

export function QaChatNav({
  items,
  activeId,
  showScrollTop,
  onSelectTurn,
  onScrollTop,
}: {
  items: QaChatNavItem[];
  activeId: number | null;
  showScrollTop: boolean;
  onSelectTurn: (id: number) => void;
  onScrollTop: () => void;
}) {
  return (
    <>
      {items.length >= 2 && (
        <nav
          aria-label="Jump to message"
          className="hidden sm:flex absolute left-2.5 top-1/2 z-10 -translate-y-1/2 flex-col items-center gap-2 rounded-full py-2"
        >
          {items.map((item, idx) => {
            const isActive = activeId === item.id;
            const preview =
              item.label.length > 60 ? `${item.label.slice(0, 60)}...` : item.label;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTurn(item.id)}
                title={`${idx + 1}. ${preview}`}
                aria-label={`Jump to message ${idx + 1}`}
                aria-current={isActive ? "true" : undefined}
                className="group/dot flex h-3 w-3 cursor-pointer items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <span
                  className={cn(
                    "block rounded-full transition-all duration-150",
                    isActive
                      ? "h-2 w-2 bg-slate-700"
                      : "h-1.5 w-1.5 bg-slate-300 group-hover/dot:scale-125 group-hover/dot:bg-slate-500",
                  )}
                />
              </button>
            );
          })}
        </nav>
      )}

      {showScrollTop && (
        <button
          type="button"
          onClick={onScrollTop}
          title="Scroll to top"
          aria-label="Scroll to top"
          className="absolute bottom-3 right-4 z-10 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-600 shadow-xs backdrop-blur-xs transition hover:border-slate-300 hover:bg-white hover:text-slate-900"
        >
          <ArrowUp size={15} weight="bold" />
        </button>
      )}
    </>
  );
}
