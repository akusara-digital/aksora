"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Checks,
  ClipboardText,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

type SubNavTab = {
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; weight?: "bold" | "regular"; className?: string }>;
  matchPaths?: string[];
  children?: SubNavTab[];
};

type SubNavGroup = {
  match: (pathname: string) => boolean;
  tabs: SubNavTab[];
};

const SUB_NAV_GROUPS: SubNavGroup[] = [
  // Test Cases & Suites (Repository) + Test Plans (Release Planning)
  {
    match: (p) =>
      p === "/test-cases" ||
      p.startsWith("/test-cases/") ||
      p.startsWith("/test-suites") ||
      (p.startsWith("/test-plans") && !p.startsWith("/test-plans/projects/")),
    tabs: [
      {
        href: "/test-cases",
        label: "Cases & Suites",
        icon: Checks,
        matchPaths: ["/test-cases", "/test-suites"],
      },
      {
        href: "/test-plans",
        label: "Test Plans",
        icon: ClipboardText,
        matchPaths: ["/test-plans"],
      },
    ],
  },
];

function isTabActive(pathname: string, tab: SubNavTab): boolean {
  if (tab.matchPaths?.length) {
    return tab.matchPaths.some((p) =>
      p === "/reports" ? pathname === "/reports" : pathname === p || pathname.startsWith(`${p}/`)
    );
  }
  return pathname === tab.href || pathname.startsWith(`${tab.href}/`);
}

function appendWs(href: string, ws: string | null): string {
  if (!ws) return href;
  return href.includes("?")
    ? `${href}&ws=${encodeURIComponent(ws)}`
    : `${href}?ws=${encodeURIComponent(ws)}`;
}

export function SectionSubNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const ws = searchParams?.get("ws") ?? null;

  const group = SUB_NAV_GROUPS.find((g) => g.match(pathname));
  if (!group) return null;

  const activePrimaryTab = group.tabs.find((tab) => isTabActive(pathname, tab));
  const secondaryTabs = activePrimaryTab?.children ?? [];

  return (
    <div className="mb-4 overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-1 overflow-x-auto px-2 py-1 scrollbar-none">
        {group.tabs.map((tab) => {
          const active = isTabActive(pathname, tab);
          const Icon = tab.icon;

          return (
            <Link
              key={tab.href}
              href={appendWs(tab.href, ws)}
              className={cn(
                "group flex cursor-pointer items-center gap-2 whitespace-nowrap rounded px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
                active
                  ? "bg-sky-50 font-semibold text-sky-700 shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon
                size={16}
                weight={active ? "bold" : "regular"}
                className={cn(
                  "shrink-0 transition-colors",
                  active ? "text-sky-600" : "text-slate-400 group-hover:text-slate-600",
                )}
              />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>

      {secondaryTabs.length > 0 && (
        <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 bg-slate-50/70 px-2.5 py-1.5 scrollbar-none">
          {secondaryTabs.map((sub) => {
            const subActive = isTabActive(pathname, sub);
            const SubIcon = sub.icon;

            return (
              <Link
                key={sub.href}
                href={appendWs(sub.href, ws)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
                  subActive
                    ? "bg-white font-semibold text-blue-700 shadow-2xs ring-1 ring-slate-200/90"
                    : "text-slate-500 hover:bg-slate-200/60 hover:text-slate-800",
                )}
              >
                <SubIcon
                  size={13}
                  weight={subActive ? "bold" : "regular"}
                  className={cn("shrink-0", subActive ? "text-blue-600" : "text-slate-400")}
                />
                <span>{sub.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
