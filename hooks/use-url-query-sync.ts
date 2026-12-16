"use client";

import { useEffect, useRef } from "react";

/**
 * Reads a URL query parameter on the client (safe during SSR).
 */
export function readUrlParam(key: string, fallback = ""): string {
  if (typeof window === "undefined") return fallback;
  const val = new URLSearchParams(window.location.search).get(key);
  return val !== null && val !== "" ? val : fallback;
}

/**
 * Reads a positive integer `page` query parameter from the URL (defaults to 1).
 */
export function readUrlPage(key = "page"): number {
  const raw = readUrlParam(key, "1");
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/**
 * Synchronizes a map of filter/pagination values into the browser URL via replaceState.
 * Values equal to empty string, null, undefined, or their default are omitted to keep URLs clean.
 */
export function useSyncUrlParams(
  params: Record<string, string | number | null | undefined>,
  defaults: Record<string, string | number> = {},
) {
  const mountedRef = useRef(false);
  const serialized = JSON.stringify(params);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }

    const current = new URLSearchParams(window.location.search);
    let changed = false;

    for (const [key, rawValue] of Object.entries(params)) {
      const value = rawValue == null ? "" : String(rawValue).trim();
      const defaultVal = defaults[key] == null ? "" : String(defaults[key]);
      const shouldOmit = !value || value === defaultVal;
      const existing = current.get(key) ?? "";

      if (shouldOmit) {
        if (current.has(key)) {
          current.delete(key);
          changed = true;
        }
      } else if (existing !== value) {
        current.set(key, value);
        changed = true;
      }
    }

    if (changed) {
      const qs = current.toString();
      const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      window.history.replaceState(null, "", nextUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);
}
