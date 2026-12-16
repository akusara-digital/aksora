import { Suspense } from "react";
import type { Metadata } from "next";
import { WeeklyReportClient } from "./weekly-report-client";
import { PageShell } from "@/components/layout/page-shell";
import { ChartLineUp } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "Reports",
};

function ReportSkeleton() {
  return (
    <PageShell
      icon={<ChartLineUp size={22} weight="bold" />}
      title="Reports"
      description="Consolidated work logs, bugs, test cases, and task progress by week or month."
      crumbs={[{ label: "Reports" }]}
    >
      <div className="space-y-4 animate-pulse">
        <div className="h-10 w-80 rounded-lg bg-gray-100" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => <div key={i} className="h-24 rounded-lg border border-gray-200 bg-gray-50" />)}
        </div>
        <div className="h-64 rounded-lg border border-gray-200 bg-gray-50" />
      </div>
    </PageShell>
  );
}

export default function WeeklyReportPage() {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <WeeklyReportClient initialReport={null} />
    </Suspense>
  );
}
