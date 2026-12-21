"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Funnel, X } from "@phosphor-icons/react";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { InlineAlert } from "@/components/ui/inline-alert";
import { CustomSelect } from "@/components/ui/custom-select";
import { usePresenceHeartbeat } from "@/components/module/use-presence-heartbeat";
import { DashboardSavedFilters } from "@/components/dashboard/dashboard-saved-filters";

import type { DashboardProps } from "@/components/dashboard/dashboard";

const Dashboard = dynamic(() => import("@/components/dashboard/dashboard").then((module) => module.Dashboard), {
  ssr: false,
  loading: () => <DashboardSkeleton />,
});

const DashboardRealtime = dynamic(
  () => import("@/components/dashboard/dashboard-realtime").then((module) => module.DashboardRealtime),
  { ssr: false, loading: () => null },
);

type DashboardData = DashboardProps;

type Props = {
  initialData: DashboardData | null;
  initialProjects: string[];
};

export function DashboardHome({ initialData, initialProjects }: Props) {
  const [data, setData] = useState<DashboardData | null>(initialData);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [projects, setProjects] = useState<string[]>(initialProjects);
  const [selectedProject, setSelectedProject] = useState("");
  const hasHydrated = useRef(false);
  const projectSelectOptions = useMemo(
    () => [
      { value: "", label: "All Projects" },
      ...projects.map((p) => ({ value: p, label: p })),
    ],
    [projects],
  );

  // Send presence heartbeats while dashboard is open
  usePresenceHeartbeat();

  // Fetch projects list (lightweight, cached server-side)
  useEffect(() => {
    let active = true;
    if (initialProjects.length > 0) return () => { active = false; };
    fetch("/api/dashboard/projects")
      .then((r) => r.json())
      .then((j) => { if (active) setProjects(j.projects || []); })
      .catch(() => {});
    return () => { active = false; };
  }, [initialProjects.length]);

  // Fetch dashboard data - skip initial fetch if server already provided it
  useEffect(() => {
    if (!hasHydrated.current) {
      hasHydrated.current = true;
      if (initialData && !selectedProject) return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    const controller = new AbortController();

    const load = async () => {
      try {
        const dataRes = await fetch(
          selectedProject ? `/api/dashboard?project=${encodeURIComponent(selectedProject)}` : "/api/dashboard",
          { signal: controller.signal }
        );
        if (!dataRes.ok) throw new Error(`Failed to load dashboard (${dataRes.status})`);
        const dataJson = await dataRes.json();
        if (!active) return;
        setData(dataJson);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (active) setError(err instanceof Error ? err.message : "Failed to load dashboard");
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => { active = false; controller.abort(); };
  }, [initialData, selectedProject]);

  if (error) {
    return (
      <InlineAlert variant="error" message={error} className="px-6 py-5" />
    );
  }

  return (
    <div className="relative space-y-6">
      <DashboardRealtime />

      {projects.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-white px-4 py-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Project scope:</span>
            <div className="w-56">
              <CustomSelect
                size="sm"
                value={selectedProject}
                onChange={(val) => setSelectedProject(val)}
                options={projectSelectOptions}
                placeholder="All Projects"
                searchable
                searchPlaceholder="Search projects..."
                icon={<Funnel size={13} weight="bold" />}
                aria-label="Project scope"
              />
            </div>
            {selectedProject && (
              <button
                type="button"
                onClick={() => setSelectedProject("")}
                className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-bold text-sky-700 transition hover:bg-sky-100"
              >
                <X size={11} weight="bold" />
                Clear filter
              </button>
            )}
          </div>

          <DashboardSavedFilters
            activeProject={selectedProject}
            availableProjects={projects}
            onApplyFilter={(project) => setSelectedProject(project)}
          />
        </div>
      )}

      <div>
        {loading || !data ? <DashboardSkeleton /> : <Dashboard {...data} />}
      </div>
    </div>
  );
}


