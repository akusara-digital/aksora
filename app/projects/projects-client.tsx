"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  FolderSimple,
  FolderSimplePlus,
  Plus,
  MagnifyingGlass,
  X,
  ArrowRight,
  ClipboardText,
  Bug,
  Kanban,
  Clock,
  Archive,
  ArrowCounterClockwise,
  Trash,
  Users,
  PencilSimple,
} from "@phosphor-icons/react";
import { QuickProjectModal } from "@/components/projects/quick-project-modal";
import { QuickEditProjectModal } from "@/components/projects/quick-edit-project-modal";
import { ProjectMembersModal } from "@/components/projects/project-members-modal";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ModulePagination } from "@/components/module/module-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { readUrlPage, readUrlParam, useSyncUrlParams } from "@/hooks/use-url-query-sync";
import { PAGE_SIZE } from "@/lib/pagination";
import { formatDate, formatDuration, cn } from "@/lib/utils";

interface ProjectItem {
  id: number;
  name: string;
  key: string;
  description: string;
  status: string;
  publicToken: string;
  createdAt: string;
  updatedAt: string;
  planCount: number;
  bugCount: number;
  taskCount: number;
  workLogMinutes?: number;
}

type TabFilter = "active" | "archived" | "all";

export function ProjectsClient() {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<TabFilter>("active");
  const [page, setPage] = useState(1);
  const hydratedRef = useRef(false);

  useEffect(() => {
    const urlTab = readUrlParam("tab", "active");
    if (urlTab === "archived" || urlTab === "all") setTab(urlTab);
    const urlQ = readUrlParam("q", "");
    if (urlQ) setSearch(urlQ);
    setPage(readUrlPage());
    hydratedRef.current = true;
  }, []);
  const [modalOpen, setModalOpen] = useState(false);
  const [membersProject, setMembersProject] = useState<ProjectItem | null>(null);
  const [editTarget, setEditTarget] = useState<ProjectItem | null>(null);

  // Deletion state
  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchProjects = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/projects");
      if (!res.ok) throw new Error("Failed to load projects.");
      const data = await res.json();
      setProjects(data.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load projects.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const handleToggleArchive = async (project: ProjectItem) => {
    const nextStatus = project.status === "archived" ? "active" : "archived";
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Failed to update project status.");
      }
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, status: nextStatus } : p)),
      );
      toast(
        nextStatus === "archived"
          ? `Project "${project.name}" archived.`
          : `Project "${project.name}" restored to active.`,
        "success",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to change project status", "error");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${deleteTarget.id}?cascade=true`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Failed to delete project.");
      }
      setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      toast(`Project "${deleteTarget.name}" deleted successfully.`, "success");
      setDeleteTarget(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to delete project", "error");
    } finally {
      setDeleting(false);
    }
  };

  const query = search.trim().toLowerCase();
  const filtered = projects.filter((p) => {
    if (tab === "active" && p.status === "archived") return false;
    if (tab === "archived" && p.status !== "archived") return false;

    if (!query) return true;
    return (
      p.name.toLowerCase().includes(query) ||
      (p.key && p.key.toLowerCase().includes(query)) ||
      (p.description && p.description.toLowerCase().includes(query))
    );
  });

  const activeCount = projects.filter((p) => p.status !== "archived").length;
  const archivedCount = projects.filter((p) => p.status === "archived").length;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedProjects = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    if (!hydratedRef.current) return;
    setPage(1);
  }, [search, tab]);

  useSyncUrlParams(
    { tab, q: search.trim(), page: safePage },
    { tab: "active", q: "", page: 1 },
  );

  return (
    <>
      <section className="overflow-hidden bg-white border border-gray-200">
        {/* Header Row */}
        <div className="border-b border-gray-200 bg-white px-4 sm:px-5 py-3 sm:py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl">
              <div className="min-w-0">
                <h2 className="text-xl font-bold tracking-tight text-gray-900">Projects</h2>
              </div>
              <p className="mt-1 text-sm text-gray-500">Projects, test plans, suites, tasks, and defects for your workspace.</p>
            </div>

            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:gap-2.5 lg:w-auto lg:flex-1 lg:justify-end">
              <div className="relative w-full min-w-0 md:w-56 lg:max-w-56">
                <div className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-gray-400">
                  <MagnifyingGlass size={14} weight="bold" />
                </div>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search projects..."
                  className="h-8 w-full border border-gray-200 bg-white pl-8 pr-7 text-[13px] outline-none transition-colors focus:border-blue-500"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute inset-y-0 right-2 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X size={12} weight="bold" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-blue-600 px-3.5 text-[13px] font-bold text-white transition hover:bg-blue-700 shadow-xs shrink-0"
              >
                <Plus size={14} weight="bold" className="shrink-0" />
                <span>New Project</span>
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Toolbar Row */}
        <div className="sticky top-0 z-[var(--z-sticky)] border-b border-gray-200 bg-white px-4 sm:px-5 py-2.5 text-sm text-gray-600">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Left: Tabs */}
            <div className="flex h-8 items-center border border-gray-200 overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => setTab("active")}
                className={cn(
                  "h-full px-3 text-[12px] font-medium transition-colors cursor-pointer",
                  tab === "active"
                    ? "bg-gray-100 text-gray-900 font-semibold"
                    : "text-gray-500 hover:bg-gray-50",
                )}
              >
                Active ({activeCount})
              </button>
              <button
                type="button"
                onClick={() => setTab("archived")}
                className={cn(
                  "h-full border-l border-gray-200 px-3 text-[12px] font-medium transition-colors cursor-pointer",
                  tab === "archived"
                    ? "bg-gray-100 text-gray-900 font-semibold"
                    : "text-gray-500 hover:bg-gray-50",
                )}
              >
                Archived ({archivedCount})
              </button>
              <button
                type="button"
                onClick={() => setTab("all")}
                className={cn(
                  "h-full border-l border-gray-200 px-3 text-[12px] font-medium transition-colors cursor-pointer",
                  tab === "all"
                    ? "bg-gray-100 text-gray-900 font-semibold"
                    : "text-gray-500 hover:bg-gray-50",
                )}
              >
                All ({projects.length})
              </button>
            </div>

            {/* Right: Info & Clear */}
            <div className="flex flex-wrap items-center gap-2.5 ml-auto">
              {(tab !== "active" || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setTab("active");
                    setSearch("");
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-md bg-gray-100 px-2.5 text-xs font-bold text-gray-600 transition hover:bg-gray-200 cursor-pointer"
                >
                  <X size={11} weight="bold" />
                  Clear
                </button>
              )}

              <div className="h-4 w-px bg-gray-200 hidden sm:block" />

              <span className="text-xs font-medium text-gray-400 hidden sm:inline">
                {filtered.length} project{filtered.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5">

      {error && <InlineAlert variant="error" message={error} />}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        projects.length === 0 ? (
          <EmptyState
            icon={<FolderSimplePlus size={24} weight="bold" />}
            title="No projects yet"
            description="Projects are the root parent for everything: test plans, test suites, sprint tasks, and bugs. Create your first project to get started."
            action={
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                Create First Project
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={<FolderSimple size={24} weight="bold" />}
            title={`No ${tab !== "all" ? tab : ""} projects found${search ? ` matching "${search}"` : ""}`}
            action={
              search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="inline-flex h-8 items-center rounded-md border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Clear search
                </button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedProjects.map((project) => {
            const isArchived = project.status === "archived";

            return (
              <div
                key={project.id}
                className={cn(
                  "group flex h-full flex-col justify-between rounded-xl border bg-white p-5 shadow-xs transition hover:shadow-sm",
                  isArchived
                    ? "border-slate-200/70 bg-slate-50/50 opacity-80"
                    : "border-slate-200 hover:border-slate-300",
                )}
              >
                <div className="flex flex-1 flex-col">
                  {/* Top bar: Key badge + status on left, actions on right */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={cn(
                          "flex h-9 min-w-9 shrink-0 items-center justify-center rounded-lg px-2 font-mono text-[11px] font-bold tracking-tight",
                          isArchived
                            ? "bg-slate-200 text-slate-600"
                            : "bg-blue-50 text-blue-600",
                        )}
                      >
                        {project.key || <FolderSimple size={18} weight="bold" />}
                      </div>
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize",
                          isArchived
                            ? "bg-slate-200 text-slate-700"
                            : "bg-emerald-50 text-emerald-700",
                        )}
                      >
                        {project.status || "active"}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {/* Archive toggle */}
                      <button
                        type="button"
                        onClick={() => handleToggleArchive(project)}
                        title={isArchived ? "Restore project" : "Archive project"}
                        aria-label={isArchived ? "Restore project" : "Archive project"}
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      >
                        {isArchived ? (
                          <ArrowCounterClockwise size={14} weight="bold" />
                        ) : (
                          <Archive size={14} weight="bold" />
                        )}
                      </button>

                      {/* Edit / Rename button */}
                      <button
                        type="button"
                        onClick={() => setEditTarget(project)}
                        title="Edit / Rename project"
                        aria-label="Edit / Rename project"
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-blue-600"
                      >
                        <PencilSimple size={14} weight="bold" />
                      </button>

                      {/* Members / Team button */}
                      <button
                        type="button"
                        onClick={() => setMembersProject(project)}
                        title="Project members & access"
                        aria-label="Project members & access"
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600"
                      >
                        <Users size={14} weight="bold" />
                      </button>

                      {/* Delete button */}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(project)}
                        title="Delete project"
                        aria-label="Delete project"
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash size={14} weight="bold" />
                      </button>
                    </div>
                  </div>

                  {/* Title & description (fixed rhythm so cards align across rows) */}
                  <div className="mt-3.5 min-w-0">
                    <Link
                      href={`/projects/${project.id}`}
                      title={project.name}
                      className="block truncate text-sm font-bold leading-snug text-slate-900 transition group-hover:text-blue-600"
                    >
                      {project.name}
                    </Link>
                    <p
                      className={cn(
                        "mt-1 line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed",
                        project.description ? "text-slate-500" : "text-slate-400",
                      )}
                    >
                      {project.description || "No description provided."}
                    </p>
                  </div>

                  {/* Counts / metrics */}
                  <div className="mt-auto pt-4">
                    <div className="grid grid-cols-4 gap-1.5 border-t border-slate-100 pt-3 text-center">
                      <Link
                        href={`/projects/${project.id}?tab=tests`}
                        className="rounded-lg bg-slate-50 px-1.5 py-2 transition hover:bg-blue-50"
                      >
                        <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-700">
                          <ClipboardText size={13} weight="bold" className="shrink-0 text-blue-500" />
                          <span>{project.planCount ?? 0}</span>
                        </div>
                        <div className="text-[10px] font-medium text-slate-400">Plans</div>
                      </Link>
                      <Link
                        href={`/projects/${project.id}?tab=bugs`}
                        className="rounded-lg bg-slate-50 px-1.5 py-2 transition hover:bg-rose-50"
                      >
                        <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-700">
                          <Bug size={13} weight="bold" className="shrink-0 text-rose-500" />
                          <span>{project.bugCount ?? 0}</span>
                        </div>
                        <div className="text-[10px] font-medium text-slate-400">Bugs</div>
                      </Link>
                      <Link
                        href={`/projects/${project.id}?tab=tasks`}
                        className="rounded-lg bg-slate-50 px-1.5 py-2 transition hover:bg-emerald-50"
                      >
                        <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-700">
                          <Kanban size={13} weight="bold" className="shrink-0 text-emerald-500" />
                          <span>{project.taskCount ?? 0}</span>
                        </div>
                        <div className="text-[10px] font-medium text-slate-400">Tasks</div>
                      </Link>
                      <Link
                        href="/work-logs"
                        className="rounded-lg bg-slate-50 px-1.5 py-2 transition hover:bg-amber-50"
                      >
                        <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-700">
                          <Clock size={13} weight="bold" className="shrink-0 text-amber-500" />
                          <span className="truncate">{formatDuration(project.workLogMinutes ?? 0)}</span>
                        </div>
                        <div className="text-[10px] font-medium text-slate-400">Logged</div>
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock size={12} weight="bold" />
                    {formatDate(project.createdAt)}
                  </span>
                  <Link
                    href={`/projects/${project.id}`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 transition hover:bg-blue-600 hover:text-white"
                  >
                    Open Hub
                    <ArrowRight size={12} weight="bold" />
                  </Link>
                </div>
              </div>
            );
          })}
          </div>
          <ModulePagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            onPrev={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
            onGoToPage={(p) => setPage(p)}
          />
        </>
      )}
        </div>
      </section>

      {/* Project Members Modal */}
      <ProjectMembersModal
        project={membersProject}
        isOpen={Boolean(membersProject)}
        onClose={() => setMembersProject(null)}
      />

      {/* Creation Modal */}
      <QuickProjectModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={() => fetchProjects()}
      />

      {/* Edit Project Modal */}
      <QuickEditProjectModal
        project={editTarget}
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        onSuccess={(updated) => {
          setProjects((prev) =>
            prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
          );
          setEditTarget(null);
        }}
      />

      {/* Protective Delete Confirmation Modal */}
      {deleteTarget && (
        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          title={`Delete Project: ${deleteTarget.name}`}
          message={
            (deleteTarget.planCount || 0) + (deleteTarget.bugCount || 0) + (deleteTarget.taskCount || 0) > 0
              ? `Warning: Project "${deleteTarget.name}" contains ${deleteTarget.planCount || 0} test plans, ${deleteTarget.bugCount || 0} bugs, and ${deleteTarget.taskCount || 0} tasks. Deleting this project will soft-delete all associated items. Are you sure you want to proceed?`
              : `Are you sure you want to delete project "${deleteTarget.name}"? This action cannot be undone.`
          }
          type="danger"
          confirmText={deleting ? "Deleting..." : "Delete Project"}
          cancelText="Cancel"
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}
