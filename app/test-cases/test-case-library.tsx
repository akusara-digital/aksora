"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Checks,
  Table,
  Plus,
  FolderPlus,
} from "@phosphor-icons/react";
import { TestCaseKanbanBoard } from "@/components/test-management/test-case-kanban-board";
import { toast } from "@/components/ui/toast";
import {
  QuickCreateCaseModal,
  QuickCreateSuiteModal,
  type PlanOption,
} from "@/components/test-management/quick-create-modals";
import { CreatePlanFromCasesModal } from "@/components/test-management/create-plan-from-cases-modal";
import {
  TestCaseTable,
  TestCaseMobileCards,
  compareTestCases,
  compareSuiteGroups,
  type TestCase,
  type SuiteGroup,
} from "@/components/test-management/test-case-table";
import { SuiteSidebarList } from "@/components/test-management/suite-sidebar-list";
import { TestCaseFilters } from "@/components/test-management/test-case-filters";
import { TestCaseSuiteHeader } from "@/components/test-management/test-case-suite-header";
import { ModulePagination } from "@/components/module/module-pagination";
import { readUrlPage, readUrlParam, useSyncUrlParams } from "@/hooks/use-url-query-sync";
import { PAGE_SIZE } from "@/lib/pagination";

type SuiteItem = {
  id: number;
  title: string;
  publicToken: string;
  status: string;
  assignee?: string;
  planTitle?: string;
  planProject?: string;
};

const ALL = "All";

export function TestCaseLibrary({
  cases,
  suites = [],
  plans = [],
  workspaceProjects = [],
  initialSearch = "",
  initialProject = "",
}: {
  cases: TestCase[];
  suites?: SuiteItem[];
  plans?: PlanOption[];
  workspaceProjects?: string[];
  initialSearch?: string;
  initialProject?: string;
}) {
  const router = useRouter();
  const search = initialSearch;
  const [filterStatus, setFilterStatus] = useState(ALL);
  const [filterProject, setFilterProject] = useState(initialProject || ALL);
  const [filterAssignee] = useState(ALL);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [showNewSuiteModal, setShowNewSuiteModal] = useState(false);
  const [showNewCaseModal, setShowNewCaseModal] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [editingCase, setEditingCase] = useState<TestCase | null>(null);
  const [planCases, setPlanCases] = useState<TestCase[] | null>(null);
  const [startingRun, setStartingRun] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [page, setPage] = useState(1);
  const hydratedRef = useRef(false);

  useEffect(() => {
    const urlStatus = readUrlParam("status", ALL);
    if (urlStatus !== ALL) setFilterStatus(urlStatus);
    const urlProject = readUrlParam("project", "");
    if (urlProject && !initialProject) setFilterProject(urlProject);
    const urlSuite = readUrlParam("suite", "");
    if (urlSuite) setSelectedKey(urlSuite);
    const urlView = readUrlParam("view", "");
    if (urlView === "kanban" || urlView === "table") {
      setViewMode(urlView);
    } else {
      try {
        const saved = window.localStorage.getItem("aksora-view-test-cases");
        if (saved === "kanban" || saved === "table") setViewMode(saved);
      } catch {
        // ignore storage errors
      }
    }
    setPage(readUrlPage());
    hydratedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      window.localStorage.setItem("aksora-view-test-cases", viewMode);
    } catch {
      // ignore storage errors
    }
  }, [viewMode]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("aksora-show-suite-sidebar");
      if (saved !== null) {
        setShowSidebar(saved === "true");
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const handleOpenCase = () => {
      setEditingCase(null);
      setShowNewCaseModal(true);
    };
    const handleOpenSuite = () => {
      setShowNewSuiteModal(true);
    };
    window.addEventListener("qa:open-new-case", handleOpenCase);
    window.addEventListener("qa:open-new-suite", handleOpenSuite);
    window.addEventListener("qa:open-form", handleOpenCase);
    return () => {
      window.removeEventListener("qa:open-new-case", handleOpenCase);
      window.removeEventListener("qa:open-new-suite", handleOpenSuite);
      window.removeEventListener("qa:open-form", handleOpenCase);
    };
  }, []);

  const toggleSidebar = () => {
    setShowSidebar((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("aksora-show-suite-sidebar", String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const projectOptions = useMemo(() => {
    const set = new Set<string>(workspaceProjects || []);
    suites.forEach((s) => {
      if (s.planProject) set.add(s.planProject);
    });
    cases.forEach((c) => {
      if (c.planProject) set.add(c.planProject);
    });
    return Array.from(set).sort();
  }, [cases, suites, workspaceProjects]);

  const suiteOptions = useMemo(() => {
    return suites.map((s) => ({
      label: s.title || `Suite #${s.id}`,
      value: String(s.id),
      project: s.planProject || undefined,
    }));
  }, [suites]);

  const projectOptionsList = useMemo(() => {
    return projectOptions.map((p) => ({ label: p, value: p }));
  }, [projectOptions]);

  const groups = useMemo<SuiteGroup[]>(() => {
    const map = new Map<string, SuiteGroup>();

    suites.forEach((s) => {
      const key = String(s.id);
      if (!map.has(key)) {
        map.set(key, {
          key,
          suiteId: s.id,
          suiteTitle: s.title || "Untitled Suite",
          suiteToken: s.publicToken || null,
          suiteStatus: s.status || "active",
          suiteAssignee: s.assignee || null,
          planTitle: s.planTitle || null,
          planProject: s.planProject || null,
          cases: [],
          passed: 0,
          failed: 0,
          blocked: 0,
          pending: 0,
        });
      }
    });

    cases.forEach((c) => {
      const key = String(c.testSuiteId ?? "unassigned");
      if (!map.has(key)) {
        map.set(key, {
          key,
          suiteId: c.testSuiteId,
          suiteTitle: c.suiteTitle || "Unassigned Suite",
          suiteToken: c.suiteToken,
          suiteStatus: c.suiteStatus,
          suiteAssignee: c.suiteAssignee || null,
          planTitle: c.planTitle,
          planProject: c.planProject,
          cases: [],
          passed: 0,
          failed: 0,
          blocked: 0,
          pending: 0,
        });
      }
      const g = map.get(key)!;
      g.cases.push(c);
      if (c.status === "Passed") g.passed++;
      else if (c.status === "Failed") g.failed++;
      else if (c.status === "Blocked") g.blocked++;
      else g.pending++;
    });

    const result = Array.from(map.values());
    result.forEach((g) => g.cases.sort(compareTestCases));
    return result.sort(compareSuiteGroups);
  }, [cases, suites]);

  const filteredGroups = useMemo<SuiteGroup[]>(() => {
    return groups
      .filter((g) => {
        if (filterProject === ALL) return true;
        return g.planProject === filterProject;
      })
      .map((g) => {
        let filteredCases = g.cases;
        if (filterStatus !== ALL) {
          filteredCases = filteredCases.filter((c) => c.status === filterStatus);
        }
        if (filterAssignee !== ALL) {
          filteredCases = filteredCases.filter(
            (c) => (c.assignee || g.suiteAssignee) === filterAssignee,
          );
        }
        if (search) {
          const q = search.toLowerCase();
          const suiteMatches =
            g.suiteTitle.toLowerCase().includes(q) ||
            (g.planTitle?.toLowerCase().includes(q) ?? false) ||
            (g.planProject?.toLowerCase().includes(q) ?? false);
          if (!suiteMatches) {
            filteredCases = filteredCases.filter(
              (c) =>
                c.caseName?.toLowerCase().includes(q) ||
                c.tcId?.toLowerCase().includes(q) ||
                c.assignee?.toLowerCase().includes(q) ||
                c.typeCase?.toLowerCase().includes(q) ||
                c.priority?.toLowerCase().includes(q) ||
                c.status?.toLowerCase().includes(q),
            );
          }
        }
        return { ...g, filteredCases };
      })
      .filter((g) => {
        if (filterStatus !== ALL || filterAssignee !== ALL) return g.filteredCases.length > 0;
        if (search) {
          const q = search.toLowerCase();
          const suiteMatches =
            g.suiteTitle.toLowerCase().includes(q) ||
            (g.planTitle?.toLowerCase().includes(q) ?? false) ||
            (g.planProject?.toLowerCase().includes(q) ?? false);
          return suiteMatches || g.filteredCases.length > 0;
        }
        return true;
      });
  }, [groups, filterProject, filterStatus, filterAssignee, search]);

  const selected = filteredGroups.find((g) => g.key === selectedKey) ?? filteredGroups[0] ?? null;
  const displayCases: TestCase[] = selected
    ? (filterStatus !== ALL || search
      ? selected.filteredCases ?? selected.cases
      : selected.cases) ?? []
    : [];
  const totalPages = Math.max(1, Math.ceil(displayCases.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedCases = displayCases.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    if (!hydratedRef.current) return;
    setPage(1);
  }, [selected?.key, filterProject, filterStatus, filterAssignee, search]);

  useSyncUrlParams(
    {
      project: filterProject,
      status: filterStatus,
      suite: selectedKey || "",
      view: viewMode,
      page: safePage,
    },
    { project: ALL, status: ALL, suite: "", view: "table", page: 1 },
  );

  const suggestedTcId = `TC-${String((selected?.cases.length ?? 0) + 1).padStart(3, "0")}`;

  const allVisibleCases = useMemo(() => {
    return cases.filter((c) => {
      if (filterProject !== ALL && c.planProject !== filterProject) return false;
      if (filterStatus !== ALL && c.status !== filterStatus) return false;
      if (filterAssignee !== ALL && (c.assignee || c.suiteAssignee) !== filterAssignee) return false;
      if (search) {
        const q = search.toLowerCase();
        const matches =
          c.caseName?.toLowerCase().includes(q) ||
          c.tcId?.toLowerCase().includes(q) ||
          c.suiteTitle?.toLowerCase().includes(q) ||
          c.planProject?.toLowerCase().includes(q) ||
          c.assignee?.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [cases, filterProject, filterStatus, filterAssignee, search]);

  const handleRunSuite = async (suiteGroup?: SuiteGroup | null) => {
    const target = suiteGroup || selected;
    if (!target) {
      toast("No test suite selected", "error");
      return;
    }
    const suiteId = Number(target.key);
    if (!suiteId || isNaN(suiteId)) {
      toast("Please select a valid test suite first.", "error");
      return;
    }
    setStartingRun(true);
    try {
      const res = await fetch("/api/execution-runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testSuiteId: suiteId,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        throw new Error(d.error || "Failed to start test run");
      }
      toast(`Test Run #${d.data?.runNumber || ""} initiated. Redirecting...`, "success");
      const token = target.suiteToken || target.key;
      router.push(`/test-execution/${token}/run/${d.data.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to start run", "error");
      setStartingRun(false);
    }
  };

  const handleKanbanStatusChange = async (caseId: number, nextStatus: string) => {
    try {
      const res = await fetch("/api/items/test-cases", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: caseId, status: nextStatus }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update status");
      }
      toast(`Test case status updated to ${nextStatus}`, "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to update status", "error");
    }
  };

  const handleOpenSuiteModal = () => {
    if (projectOptions.length === 0) {
      toast("No projects found in this workspace. You must create a project first before creating a suite.", "warning");
    }
    setShowNewSuiteModal(true);
  };

  const handleOpenCaseModal = (tc?: TestCase | null) => {
    if (projectOptions.length === 0) {
      toast("No projects found in this workspace. You must create a project first before creating a test case.", "warning");
    }
    setEditingCase(tc ?? null);
    setShowNewCaseModal(true);
  };

  return (
    <div className="space-y-3 pb-6">
      <TestCaseFilters
        projectOptions={projectOptions}
        filterProject={filterProject}
        setFilterProject={setFilterProject}
        filterStatus={filterStatus}
        setFilterStatus={setFilterStatus}
        suitesCount={filteredGroups.length}
        onOpenNewSuiteModal={handleOpenSuiteModal}
        onOpenNewCaseModal={() => handleOpenCaseModal(null)}
        viewMode={viewMode}
        onSetViewMode={setViewMode}
        allConstant={ALL}
      />

      {viewMode === "kanban" ? (
        <div className="flex-1 overflow-auto rounded-lg border border-gray-200/80 bg-gray-50/50 p-4 min-h-[550px]">
          <TestCaseKanbanBoard
            cases={allVisibleCases}
            onSelectCase={(tc: TestCase) => handleOpenCaseModal(tc)}
            onAddCase={() => handleOpenCaseModal(null)}
            onStatusChange={handleKanbanStatusChange}
          />
        </div>
      ) : (
        <div>
          <div className="flex flex-col gap-4 lg:h-[calc(100vh-310px)] lg:min-h-[500px] lg:flex-row">
            {/* Left Pane: Test Suites */}
            <SuiteSidebarList
              filteredGroups={filteredGroups}
              allGroupsCount={groups.length}
              selectedKey={selectedKey}
              onSelectKey={(key) => setSelectedKey(key)}
              onOpenNewSuiteModal={handleOpenSuiteModal}
              onRunSuite={handleRunSuite}
              collapsed={!showSidebar}
              onToggleCollapsed={toggleSidebar}
              filterStatus={filterStatus}
              filterAssignee={filterAssignee}
              search={search}
              allConstant={ALL}
            />

            {/* Right Pane: Test Cases */}
            <div className="flex min-h-[520px] flex-1 flex-col overflow-hidden">
              {!selected ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-gray-400">
                  <Table size={40} weight="bold" />
                  <p className="text-sm font-semibold text-gray-700">
                    {groups.length === 0
                      ? "Start by creating a Test Suite or Test Case"
                      : "Select a suite to view test cases"}
                  </p>
                  <p className="max-w-sm text-xs text-gray-500">
                    {groups.length === 0
                      ? "Test cases live inside suites. Create your first suite or test case directly to get started."
                      : "Choose any suite from the left panel to inspect, edit, or add test cases."}
                  </p>
                  {groups.length === 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleOpenSuiteModal}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition shadow-2xs"
                      >
                        <FolderPlus size={15} weight="bold" className="text-gray-500" />
                        Create First Suite
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenCaseModal(null)}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-blue-600 px-4 text-xs font-bold text-white transition hover:bg-blue-700 shadow-2xs"
                      >
                        <Plus size={15} weight="bold" />
                        Create First Test Case
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <TestCaseSuiteHeader
                    selected={selected}
                    onAddCase={() => handleOpenCaseModal(null)}
                    onRunSuite={() => handleRunSuite(selected)}
                    startingRun={startingRun}
                  />

                  {displayCases.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-gray-400">
                      <Checks size={32} weight="bold" />
                      <p className="text-sm font-semibold text-gray-700">
                        {selected.cases.length === 0
                          ? "No test cases in this suite yet"
                          : "No cases match this filter"}
                      </p>
                      {selected.cases.length === 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenCaseModal(null)}
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-blue-600 px-4 text-xs font-semibold text-white transition hover:bg-blue-700 shadow-sm"
                        >
                          <Plus size={14} weight="bold" />
                          Add First Test Case
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col overflow-hidden">
                      <TestCaseMobileCards
                        displayCases={paginatedCases}
                        suiteAssignee={selected.suiteAssignee}
                      />
                      <div className="hidden flex-1 overflow-auto md:block">
                        <TestCaseTable
                          displayCases={paginatedCases}
                          suiteAssignee={selected.suiteAssignee}
                          onCreateTestPlan={(selectedCases) => setPlanCases(selectedCases)}
                        />
                      </div>
                      <div className="px-4 pb-4">
                        <ModulePagination
                          page={safePage}
                          totalPages={totalPages}
                          totalItems={displayCases.length}
                          pageSize={PAGE_SIZE}
                          onPrev={() => setPage((p) => Math.max(1, p - 1))}
                          onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
                          onGoToPage={(p) => setPage(p)}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <QuickCreateSuiteModal
        isOpen={showNewSuiteModal}
        plans={plans}
        defaultProject={filterProject !== ALL ? filterProject : undefined}
        projectOptions={projectOptions}
        onClose={() => setShowNewSuiteModal(false)}
        onCreated={(newSuiteId) => setSelectedKey(newSuiteId)}
      />

      <QuickCreateCaseModal
        isOpen={showNewCaseModal}
        suiteId={
          editingCase
            ? String(editingCase.testSuiteId)
            : String(selected?.cases[0]?.testSuiteId || selected?.key || suites[0]?.id || "")
        }
        suiteTitle={
          editingCase
            ? (editingCase.suiteTitle || "")
            : (selected?.suiteTitle || suites[0]?.title || "")
        }
        project={editingCase?.planProject || (filterProject !== ALL ? filterProject : undefined)}
        projectOptions={projectOptionsList}
        suiteOptions={suiteOptions}
        suggestedTcId={suggestedTcId}
        initialData={editingCase ? (editingCase as unknown as Record<string, unknown>) : null}
        onClose={() => {
          setShowNewCaseModal(false);
          setEditingCase(null);
        }}
      />

      {planCases && (
        <CreatePlanFromCasesModal
          isOpen={!!planCases}
          selectedCases={planCases}
          projectOptions={projectOptions}
          defaultProject={filterProject !== ALL ? filterProject : undefined}
          onClose={() => setPlanCases(null)}
          onSuccess={(planToken) => {
            setPlanCases(null);
            router.push(`/test-plans/${planToken}`);
          }}
        />
      )}
    </div>
  );
}
