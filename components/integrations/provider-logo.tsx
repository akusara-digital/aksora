"use client";

import type { TrackerKind } from "@/components/integrations/tracker-form-modal";

export type ProviderKind = TrackerKind | "sicmundus";

export function ProviderLogo({ kind, size = 18 }: { kind: ProviderKind; size?: number }) {
  if (kind === "jira") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#2684FF" d="M11.53 2c0 2.4 1.97 4.35 4.35 4.35h1.78v1.7c0 2.4 1.94 4.34 4.34 4.35V2.84a.84.84 0 0 0-.84-.84h-9.63z" />
        <path fill="#2684FF" opacity=".85" d="M6.77 6.8a4.362 4.362 0 0 0 4.34 4.34h1.8v1.72a4.362 4.362 0 0 0 4.34 4.34V7.63a.84.84 0 0 0-.83-.83H6.77z" />
        <path fill="#0052CC" d="M2 11.6c0 2.4 1.95 4.34 4.35 4.35h1.78v1.72c0 2.4 1.94 4.34 4.35 4.33v-9.57a.84.84 0 0 0-.84-.83H2z" />
      </svg>
    );
  }
  if (kind === "trello") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="3" fill="#0079BF" />
        <rect x="5.5" y="5.5" width="5.5" height="12" rx="1" fill="#fff" />
        <rect x="13" y="5.5" width="5.5" height="7.5" rx="1" fill="#fff" />
      </svg>
    );
  }
  if (kind === "lark") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#3370FF" d="M4 4l8.5 3.5L20 4l-3.5 8.5L20 20l-8.5-3.5L4 20l3.5-8.5z" />
        <circle cx="12" cy="12" r="2.6" fill="#00D6B9" />
      </svg>
    );
  }
  if (kind === "github") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#181717" aria-hidden="true">
        <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2.16c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.26 5.67.42.36.79 1.07.79 2.16v3.2c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" fill="#7C3AED" />
      <path d="M8 12.5l2.5 2.5L16 9.5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}
