"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import {
  Buildings,
  ChartLine,
  ClockCounterClockwise,
  CurrencyCircleDollar,
  EnvelopeSimple,
  Export,
  Headset,
  Megaphone,
  Warning,
} from "@phosphor-icons/react";

const OverviewTab = dynamic(
  () => import("@/app/admin/overview/admin-overview-tab").then((m) => m.OverviewTab),
  { ssr: false, loading: () => <div className="h-96 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" /> },
);
const RevenueTab = dynamic(
  () => import("@/app/admin/overview/admin-revenue-tab").then((m) => m.RevenueTab),
  { ssr: false, loading: () => <div className="h-96 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" /> },
);
const AnnouncementsTab = dynamic(
  () => import("@/app/admin/overview/admin-other-tabs").then((m) => m.AnnouncementsTab),
  { ssr: false, loading: () => <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" /> },
);
const TicketsTab = dynamic(
  () => import("@/app/admin/overview/admin-other-tabs").then((m) => m.TicketsTab),
  { ssr: false, loading: () => <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" /> },
);
const AuditLogTab = dynamic(
  () => import("@/app/admin/overview/admin-other-tabs").then((m) => m.AuditLogTab),
  { ssr: false, loading: () => <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" /> },
);
const AbTestTab = dynamic(
  () => import("@/app/admin/overview/admin-other-tabs").then((m) => m.AbTestTab),
  { ssr: false, loading: () => <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" /> },
);
const EmailLogTab = dynamic(
  () => import("@/app/admin/overview/admin-other-tabs").then((m) => m.EmailLogTab),
  { ssr: false, loading: () => <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" /> },
);
const AbuseTab = dynamic(
  () => import("@/app/admin/overview/admin-other-tabs").then((m) => m.AbuseTab),
  { ssr: false, loading: () => <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" /> },
);

type Tab = "overview" | "revenue" | "announcements" | "tickets" | "audit" | "abtest" | "emails" | "abuse";

const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
  { key: "overview", label: "Overview", icon: <Buildings size={14} weight="bold" /> },
  { key: "revenue", label: "Revenue", icon: <CurrencyCircleDollar size={14} weight="bold" /> },
  { key: "announcements", label: "Announcements", icon: <Megaphone size={14} weight="bold" /> },
  { key: "tickets", label: "Tickets", icon: <Headset size={14} weight="bold" /> },
  { key: "audit", label: "Audit Log", icon: <ClockCounterClockwise size={14} weight="bold" /> },
  { key: "abtest", label: "A/B Test", icon: <ChartLine size={14} weight="bold" /> },
  { key: "emails", label: "Emails", icon: <EnvelopeSimple size={14} weight="bold" /> },
  { key: "abuse", label: "Abuse", icon: <Warning size={14} weight="bold" /> },
];

export function AdminExportButton() {
  const [open, setOpen] = useState(false);
  const download = (type: string) => {
    window.open(`/api/admin/export?type=${type}`, "_blank");
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
      >
        <Export size={14} weight="bold" />
        <span>Export</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {[
            { type: "summary", label: "Platform Summary" },
            { type: "companies", label: "Companies List" },
            { type: "revenue", label: "Revenue Report" },
            { type: "usage", label: "Usage Metrics" },
          ].map((item) => (
            <button
              key={item.type}
              type="button"
              onClick={() => download(item.type)}
              className="block w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminDashboardClient() {
  const [tab, setTab] = useState<Tab>("overview");

  return (
    <div className="space-y-6">
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white px-2 shadow-2xs">
        <div className="flex min-w-max items-center gap-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer ${
                tab === t.key
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        {tab === "overview" && <OverviewTab />}
        {tab === "revenue" && <RevenueTab />}
        {tab === "announcements" && <AnnouncementsTab />}
        {tab === "tickets" && <TicketsTab />}
        {tab === "audit" && <AuditLogTab />}
        {tab === "abtest" && <AbTestTab />}
        {tab === "emails" && <EmailLogTab />}
        {tab === "abuse" && <AbuseTab />}
      </div>
    </div>
  );
}
