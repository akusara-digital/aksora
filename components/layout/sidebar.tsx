"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { CaretLeft, CaretRight, ArrowSquareOut } from "@phosphor-icons/react";
import { BugSnapIcon } from "@/components/shared/bugsnap-icon";
import { cn } from "@/lib/utils";
import { createPortal } from "react-dom";
import { normalizeRole } from "@/lib/roles";
import { BrandMark } from "@/components/shared/brand-mark";
import { filterFooterItems, filterGroups, SidebarNavItem, SidebarSection } from "@/components/layout/sidebar-nav";
import { SidebarWorkspaceSwitcher } from "@/components/layout/sidebar-workspace-switcher";
import { useTranslation } from "@/hooks/use-translation";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { UI_FLAGS } from "@/lib/ui-feature-flags";

// Re-export NotificationPanel for consumers that import from sidebar
export { NotificationPanel } from "@/components/layout/sidebar-notifications";

type TooltipState = { label: string; y: number } | null;

function SidebarTooltip({ tooltip }: { tooltip: TooltipState }) {
  if (!tooltip) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed z-[var(--z-tooltip)] flex items-center"
      style={{ top: tooltip.y, left: "calc(var(--sidebar-collapsed) + 4px)" }}
    >
      <div className="whitespace-nowrap bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-md">
        {tooltip.label}
      </div>
    </div>,
    document.body
  );
}

function SidebarActionButton({
  collapsed,
  onClick,
  onMouseEnter,
  onMouseLeave,
  tone,
  icon,
  label,
}: {
  collapsed: boolean;
  onClick: () => void;
  onMouseEnter: (e: React.MouseEvent<HTMLElement>) => void;
  onMouseLeave: () => void;
  tone: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={cn(
        "flex h-9 cursor-pointer items-center text-[13px] font-medium transition-colors duration-100 rounded-md",
        tone,
        collapsed ? "w-8 mx-auto justify-center px-0" : "w-[calc(100%-1rem)] mx-2 gap-2.5 px-2.5",
      )}
    >
      {icon}
      <span className={cn("overflow-hidden whitespace-nowrap transition-all duration-150", collapsed ? "opacity-0 w-0" : "opacity-100 w-auto")}>
        {label}
      </span>
    </button>
  );
}

export function Sidebar({
  collapsed,
  onToggle,
  userRole = "",
  userEmail = "",
}: {
  collapsed: boolean;
  onToggle: () => void;
  onLogout?: () => void;
  userRole?: string;
  userEmail?: string;
}) {
  const pathname = usePathname();
  const { dict: t } = useTranslation();
  const [tooltip, setTooltip] = useState<TooltipState>(null);
  const role = normalizeRole(userRole);
  const visibleGroups = filterGroups(role, t.sidebar, userEmail);
  const footerItems = filterFooterItems(role, t.sidebar);

  const bugsnapHref = process.env.NEXT_PUBLIC_BUGSNAP_URL || "https://bugsnap.akusaraproject.my.id";

  function showTooltip(e: React.MouseEvent<HTMLElement>, label: string) {
    if (!collapsed) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setTooltip({ label, y: rect.top + rect.height / 2 - 12 });
  }
  function hideTooltip() { setTooltip(null); }

  return (
    <>
      <SidebarTooltip tooltip={tooltip} />

      <aside
        suppressHydrationWarning
        className={cn(
          "fixed inset-y-0 left-0 top-0 z-[var(--z-sidebar)] flex h-full border-r border-slate-200 bg-[linear-gradient(180deg,var(--bg-sidebar)_0%,var(--bg-app)_100%)] transition-all duration-150 ease-in-out",
          collapsed ? "w-[64px]" : "w-[240px]",
        )}
      >
        <div className="flex w-full flex-col">
          {/* Logo */}
          <div className={cn("flex items-center gap-2.5 border-b border-slate-200 px-4 py-3", collapsed ? "justify-center" : "")}>
            <BrandMark
              compact
              showLabel={!collapsed}
              labelClassName={cn(
                "transition-all duration-150 origin-left",
                collapsed ? "opacity-0 scale-0 w-0 overflow-hidden" : "opacity-100 scale-100 w-auto"
              )}
            />
          </div>

          {/* Global Workspace Switcher */}
          <SidebarWorkspaceSwitcher collapsed={collapsed} />

          {/* Nav */}
          <div className={cn("flex-1 overflow-y-auto py-3", collapsed ? "px-1" : "px-0")}>
            <nav className="space-y-3">
              {visibleGroups.map((group) => (
                <SidebarSection
                  key={group.title || "dashboard"}
                  group={group}
                  pathname={pathname}
                  collapsed={collapsed}
                  showTooltip={showTooltip}
                  hideTooltip={hideTooltip}
                />
              ))}

              {/* Utility Links (Settings) - part of the scrollable nav, not pinned */}
              {footerItems.length > 0 && (
                <div className={cn("space-y-0.5 border-t border-slate-200 pt-3", collapsed ? "mx-1" : "mx-3")}>
                  {footerItems.map((item) => (
                    <SidebarNavItem
                      key={item.href}
                      item={item}
                      pathname={pathname}
                      collapsed={collapsed}
                      showTooltip={showTooltip}
                      hideTooltip={hideTooltip}
                    />
                  ))}
                </div>
              )}
            </nav>
          </div>

          {/* Bottom actions (always pinned) */}
          <div className="mt-auto border-t border-slate-200 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {/* Sister App (BugSnap) */}
            {UI_FLAGS.SIDEBAR_SISTER_APPS_AND_LANG && (
              <div className="pb-1.5 mb-1.5 border-b border-slate-200">
                {!collapsed && (
                  <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400 select-none">
                    {t.sidebar?.sisterApps || "Try Other Apps"}
                  </div>
                )}
                <a
                  href={bugsnapHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onMouseEnter={(e) => showTooltip(e, t.sidebar?.bugsnap || "BugSnap (Screen Recorder)")}
                  onMouseLeave={hideTooltip}
                  className={cn(
                    "flex h-8 cursor-pointer items-center text-[12px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors rounded-md group",
                    collapsed ? "w-8 mx-auto justify-center px-0" : "w-[calc(100%-1rem)] mx-2 justify-between px-2.5"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <BugSnapIcon size={16} />
                    <span className={cn("overflow-hidden whitespace-nowrap transition-all duration-150", collapsed ? "opacity-0 w-0" : "opacity-100 w-auto")}>
                      {t.sidebar?.bugsnap || "BugSnap (Screen Recorder)"}
                    </span>
                  </span>
                  {!collapsed && <ArrowSquareOut size={12} className="text-slate-400 group-hover:text-slate-700" />}
                </a>
              </div>
            )}

            {UI_FLAGS.SIDEBAR_SISTER_APPS_AND_LANG && !collapsed && (
              <div className="flex items-center justify-between px-3 pb-1.5 pt-0.5">
                <span className="text-[11px] font-medium text-slate-400">{t.switcher?.language || "Language"}</span>
                <LanguageSwitcher />
              </div>
            )}
            <SidebarActionButton
              collapsed={collapsed}
              onClick={onToggle}
              onMouseEnter={(e) => showTooltip(e, collapsed ? t.sidebar.expand : "")}
              onMouseLeave={hideTooltip}
              tone="text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              icon={collapsed ? <CaretRight size={16} weight="bold" /> : <CaretLeft size={16} weight="bold" />}
              label={t.sidebar.collapse}
            />
          </div>
        </div>
      </aside>
    </>
  );
}
