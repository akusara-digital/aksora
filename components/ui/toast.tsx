"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle, WarningCircle, X, Info } from "@phosphor-icons/react";
import { humanizeErrorMessage } from "@/lib/error-utils";

type ToastType = "success" | "error" | "info" | "warning";

interface Toast {
  id: string;
  signature: string;
  message: string;
  type: ToastType;
  expiresAt?: number;
  remaining?: number;
  actionLabel?: string;
  onAction?: () => void;
}

type ToastOptions = {
  duration?: number;
  persist?: boolean;
  countdown?: boolean;
  actionLabel?: string;
  onAction?: () => void;
};

type ToastHandler = (message: string, type: ToastType, options?: ToastOptions) => void;

let toastFn: ToastHandler | undefined;
const activeToastSignatures = new Set<string>();

function buildToastSignature(message: string, type: ToastType, options?: ToastOptions) {
  return [
    type,
    message,
    options?.persist ? "persist" : (options?.duration ?? 5000),
    options?.countdown ? 1 : 0,
    options?.actionLabel ?? "",
    options?.onAction ? 1 : 0,
  ].join("|");
}

export function toast(message: unknown, type: ToastType = "success", options?: ToastOptions) {
  if (!toastFn) return;

  const rawStr =
    typeof message === "string"
      ? message
      : message instanceof Error
      ? message.message
      : typeof message === "object" && message !== null
      ? String((message as { error?: unknown; message?: unknown }).error || (message as { error?: unknown; message?: unknown }).message || JSON.stringify(message))
      : String(message ?? "");

  const sanitized =
    type === "error" ||
    type === "warning" ||
    rawStr.includes("<") ||
    rawStr.startsWith("{") ||
    rawStr.startsWith("[") ||
    rawStr.toLowerCase().includes("error") ||
    rawStr.toLowerCase().includes("failed")
      ? humanizeErrorMessage(rawStr, rawStr)
      : rawStr;

  const signature = buildToastSignature(sanitized, type, options);
  if (activeToastSignatures.has(signature)) return;
  toastFn(sanitized, type, options);
}

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const defaultDuration = 5000;
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const handler: ToastHandler = (message, type, options) => {
      const id = Math.random().toString(36).substring(2, 9);
      const signature = buildToastSignature(message, type, options);
      const persist = options?.persist === true || options?.duration === 0;
      const duration = options?.duration ?? defaultDuration;
      activeToastSignatures.add(signature);
      setToasts((prev) => {
        for (const old of prev) {
          activeToastSignatures.delete(old.signature);
        }
        return [{
          id,
          signature,
          message,
          type,
          expiresAt: !persist && options?.countdown ? Date.now() + duration : undefined,
          remaining: !persist && options?.countdown ? Math.ceil(duration / 1000) : undefined,
          actionLabel: options?.actionLabel,
          onAction: options?.onAction,
        }];
      });
      if (!persist && duration > 0) {
        setTimeout(() => {
          activeToastSignatures.delete(signature);
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, duration);
      }
    };
    toastFn = handler;
    return () => {
      if (toastFn === handler) {
        toastFn = undefined;
      }
      activeToastSignatures.clear();
    };
  }, []);

  // Update countdown remaining seconds via interval (avoids impure Date.now() in render)
  useEffect(() => {
    tickRef.current = setInterval(() => {
      setToasts((prev) => {
        const hasCountdown = prev.some((t) => t.expiresAt != null);
        if (!hasCountdown) return prev;
        const now = Date.now();
        return prev.map((t) =>
          t.expiresAt != null
            ? { ...t, remaining: Math.max(1, Math.ceil((t.expiresAt - now) / 1000)) }
            : t
        );
      });
    }, 250);
    return () => { if (tickRef.current) clearInterval(tickRef.current); };
  }, []);

  const removeToast = useCallback((id: string, signature: string) => {
    activeToastSignatures.delete(signature);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <div className="fixed top-6 right-6 z-[100] flex flex-col items-end gap-2">
      {toasts.slice(-1).map((t) => (
        <div
          key={t.id}
          className="flex min-w-[280px] max-w-md items-center gap-2.5 border border-gray-200 bg-white p-3 shadow-lg animate-in fade-in duration-100"
        >
          {t.type === "success" && <CheckCircle size={18} className="text-emerald-500 shrink-0" weight="fill" />}
          {t.type === "error" && <WarningCircle size={18} className="text-rose-500 shrink-0" weight="fill" />}
          {t.type === "warning" && <WarningCircle size={18} className="text-amber-500 shrink-0" weight="fill" />}
          {t.type === "info" && <Info size={18} className="text-blue-500 shrink-0" weight="fill" />}

          <p className="flex-1 text-xs font-medium text-gray-800 break-words whitespace-pre-line leading-relaxed max-h-40 overflow-y-auto">
            {t.message}
            {t.remaining != null ? ` ${t.remaining}s` : ""}
          </p>
          {t.onAction && (
            <button
              onClick={() => {
                t.onAction?.();
                removeToast(t.id, t.signature);
              }}
              className="border border-blue-200 px-2 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-50"
            >
              {t.actionLabel ?? "Undo"}
            </button>
          )}

          <button
            type="button"
            aria-label="Close notification"
            onClick={() => removeToast(t.id, t.signature)}
            className="shrink-0 rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
