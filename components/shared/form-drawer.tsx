"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

type FormDrawerProps = {
  open: boolean;
  title: string;
  subtitle?: string;
  titleAccessory?: ReactNode;
  headerAccessory?: ReactNode;
  customHeader?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** Tailwind max-width class. Default "max-w-2xl" suits most forms; pass "max-w-5xl" for wide module forms. */
  size?: "sm" | "md" | "lg" | "xl";
  isBusy?: boolean;
  closeOnBackdrop?: boolean;
};

const SIZE_MAP: Record<string, string> = {
  sm: "max-w-sm",
  md: "max-w-3xl",
  lg: "max-w-4xl",
  xl: "max-w-5xl",
};

export function FormDrawer({
  open,
  title,
  subtitle,
  titleAccessory,
  headerAccessory,
  customHeader,
  onClose,
  children,
  size = "xl",
  isBusy = false,
  closeOnBackdrop = true,
}: FormDrawerProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isBusy || closeOnBackdrop === false) return;
        onClose();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, onClose, isBusy, closeOnBackdrop]);

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6">
      <div
        className="absolute inset-0 bg-black/30 animate-in fade-in duration-100"
        onClick={() => {
          if (isBusy || closeOnBackdrop === false) return;
          onClose();
        }}
      />
      <div
        ref={ref}
        className={cn(
          "relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-xl bg-white border border-gray-200 shadow-lg",
          SIZE_MAP[size] ?? "max-w-3xl",
          "animate-modal-in",
        )}
      >
        {customHeader ? (
          customHeader
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-base font-bold text-gray-900 shrink-0">{title}</h3>
                {titleAccessory}
              </div>
              {subtitle && <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>}
            </div>
            <div className="flex items-center gap-2">
              {headerAccessory}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 cursor-pointer"
                aria-label="Close"
              >
                <X size={16} weight="bold" />
              </button>
            </div>
          </div>
        )}
        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {children}
        </div>
      </div>
    </div>
  );
}
