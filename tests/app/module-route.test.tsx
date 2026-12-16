import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { moduleOrder } from "@/lib/modules";

type WorkspaceRow = Record<string, unknown> & { id: string | number };
type ModuleWorkspaceProps = {
  module: string;
  rows: WorkspaceRow[];
  kanbanRows?: WorkspaceRow[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  initialFormValues: Record<string, string>;
  user: Record<string, unknown> | null;
  relatedOptions?: Record<string, Array<{ label: string; value: string }>>;
  versionSequenceDefaultValue?: string;
  hiddenFields?: string[];
  viewId?: string | null;
};
type ModuleRowsPageResult = { rows: WorkspaceRow[]; total: number };
type TestCaseStat = { passed: number; failed: number; total: number };
type TestSuiteRow = {
  id: string | number;
  testPlanId: string | number;
  title: string;
  publicToken: string;
};

const mocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  moduleWorkspace: vi.fn(() => <div data-testid="module-workspace" />),
  getModuleRowsPage: vi.fn(async (module: string): Promise<ModuleRowsPageResult> => {
    if (module === "users") {
      return {
        rows: [
          { id: 1, name: "Alice", email: "alice@example.com", role: "pm", company: "acme" },
        ],
        total: 1,
      };
    }
    return { rows: [], total: 0 };
  }),
  getAssigneeOptions: vi.fn(async () => [
    { value: "Rina", label: "Rina" },
    { value: "Budi", label: "Budi" },
  ]),
  getProjectOptions: vi.fn(async () => []),
  getTestPlanReferenceRows: vi.fn(async () => [
    { id: "1", title: "Plan A", project: "Acme", publicToken: "tok", sprint: "Sprint 1" },
  ]),
  getTestCaseStatsBySuiteIds: vi.fn(async (): Promise<Map<string, TestCaseStat>> => new Map<string, TestCaseStat>()),
  getTestSuitesByPlanIds: vi.fn(async (): Promise<TestSuiteRow[]> => []),
  getModuleRows: vi.fn(async (module: string): Promise<WorkspaceRow[]> => {
    if (module === "users") {
      return [
        { id: 1, name: "Alice", email: "alice@example.com", role: "pm", company: "acme" },
      ];
    }
    if (module === "deployments") {
      return [
        { id: 1, version: "v1.0.4" },
        { id: 2, version: "v1.0.3" },
      ];
    }
    if (module === "assignees") {
      return [
        { id: 1, name: "Rina" },
        { id: 2, name: "Budi" },
      ];
    }
    return [];
  }),
  getCurrentUser: vi.fn(async () => ({ id: 1, name: "PM", role: "pm", company: "acme", email: "pm@example.com" })),
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
}));

vi.mock("@/components/module/module-workspace", () => ({
  ModuleWorkspace: mocks.moduleWorkspace,
}));

vi.mock("@/lib/data", () => ({
  getModuleRows: mocks.getModuleRows,
  getModuleKanbanRows: mocks.getModuleRows,
  getModuleRowsPage: mocks.getModuleRowsPage,
  getAssigneeOptions: mocks.getAssigneeOptions,
  getProjectOptions: mocks.getProjectOptions,
  getTestPlanReferenceRows: mocks.getTestPlanReferenceRows,
  getTestCaseStatsBySuiteIds: mocks.getTestCaseStatsBySuiteIds,
  getTestSuitesByPlanIds: mocks.getTestSuitesByPlanIds,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

import ModulePage from "@/app/[module]/page";

beforeEach(() => {
  vi.clearAllMocks();
});

function getModuleWorkspaceProps() {
  const moduleWorkspaceMock = mocks.moduleWorkspace as unknown as {
    mock: { calls: Array<[ModuleWorkspaceProps]> };
  };
  return moduleWorkspaceMock.mock.calls.at(-1)![0];
}

describe("module route", () => {
  it("has configured module paths", () => {
    expect(moduleOrder.length).toBeGreaterThan(0);
    expect(moduleOrder[0]).toBeTruthy();
  });

  it("passes loaded data and query params to ModuleWorkspace", async () => {
    const element = await ModulePage({
      params: Promise.resolve({ module: "users" }),
      searchParams: Promise.resolve({ company: "acme", preset: ["x", "y"] }),
    });

    renderToStaticMarkup(element);

    expect(mocks.getModuleRowsPage).toHaveBeenCalledWith("users", 1, 10, "", undefined, "", {});
    expect(mocks.getAssigneeOptions).toHaveBeenCalled();
    expect(mocks.moduleWorkspace).toHaveBeenCalled();

    const props = getModuleWorkspaceProps();
    expect(props.module).toBe("users");
    expect(props.rows).toEqual([
      { id: 1, name: "Alice", email: "alice@example.com", role: "pm", company: "acme" },
    ]);
    expect(props.initialFormValues).toEqual({
      company: "acme",
      preset: "x",
    });
    expect(props.user).toEqual({
      id: 1,
      name: "PM",
      role: "pm",
      company: "acme",
      email: "pm@example.com",
    });
  });

  it("loads test suite metadata and row spans", async () => {
    mocks.getModuleRowsPage.mockResolvedValueOnce({
      rows: [
        { id: 11, title: "Suite B", testPlanId: 1, publicToken: "suite-b", project: "Acme" },
        { id: 12, title: "Suite A", testPlanId: 1, publicToken: "suite-a", project: "Acme" },
      ],
      total: 2,
    });
    mocks.getTestCaseStatsBySuiteIds.mockResolvedValueOnce(
      new Map([
        ["11", { passed: 4, failed: 1, total: 5 }],
        ["12", { passed: 2, failed: 0, total: 2 }],
      ]),
    );

    const element = await ModulePage({
      params: Promise.resolve({ module: "test-suites" }),
      searchParams: Promise.resolve({ page: "1" }),
    });

    renderToStaticMarkup(element);

    const props = getModuleWorkspaceProps();
    expect(mocks.getTestPlanReferenceRows).toHaveBeenCalled();
    expect(mocks.getTestCaseStatsBySuiteIds).toHaveBeenCalledWith([11, 12]);
    expect(props.relatedOptions).toMatchObject({
      testPlanId: [
        { value: "1", label: "Plan A" },
      ],
    });
    expect(props.rows).toEqual([
      {
        id: 12,
        title: "Suite A",
        testPlanId: 1,
        publicToken: "suite-a",
        token: "suite-a",
        project: "Acme",
        testPlanLabel: "Plan A",
        testPlanToken: "tok",
        projectLabel: "Acme",
        testSuiteId: "12",
        passed: 2,
        failed: 0,
        total: 2,
        testPlanRowSpan: 2,
      },
      {
        id: 11,
        title: "Suite B",
        testPlanId: 1,
        publicToken: "suite-b",
        token: "suite-b",
        project: "Acme",
        testPlanLabel: "Plan A",
        testPlanToken: "tok",
        projectLabel: "Acme",
        testSuiteId: "11",
        passed: 4,
        failed: 1,
        total: 5,
        testPlanRowSpan: 0,
      },
    ]);
  });

  it("pre-fills deployment version from the latest deployment", async () => {
    mocks.getModuleRowsPage.mockResolvedValueOnce({
      rows: [
        { id: 1, date: "2026-05-06", version: "v1.0.4", project: "VanApp" },
      ],
      total: 1,
    });

    const element = await ModulePage({
      params: Promise.resolve({ module: "deployments" }),
      searchParams: Promise.resolve({ page: "1" }),
    });

    renderToStaticMarkup(element);

    const props = getModuleWorkspaceProps();
    expect(props.initialFormValues).toMatchObject({
      version: "v1.0.5",
    });
  });

  it("loads related suites for test plans and clamps page overflow", async () => {
    mocks.getModuleRowsPage.mockResolvedValueOnce({
      rows: [
        { id: 7, title: "Plan X", project: "Beta" },
      ],
      total: 1,
    });
    mocks.getTestSuitesByPlanIds.mockResolvedValueOnce([
      { id: 21, testPlanId: 7, title: "Suite 1", publicToken: "suite-1" },
      { id: 22, testPlanId: 7, title: "Suite 2", publicToken: "suite-2" },
    ]);
    mocks.getModuleRowsPage.mockResolvedValueOnce({
      rows: [
        { id: 7, title: "Plan X", project: "Beta" },
      ],
      total: 1,
    });

    const element = await ModulePage({
      params: Promise.resolve({ module: "test-plans" }),
      searchParams: Promise.resolve({ page: "5" }),
    });

    renderToStaticMarkup(element);

    const props = getModuleWorkspaceProps();
    expect(mocks.getModuleRowsPage).toHaveBeenNthCalledWith(1, "test-plans", 5, 10, "", undefined, "", {});
    expect(mocks.getModuleRowsPage).toHaveBeenNthCalledWith(2, "test-plans", 1, 10, "", undefined, "", {});
    expect(mocks.getTestSuitesByPlanIds).toHaveBeenCalledWith([7]);
    expect(props.currentPage).toBe(1);
    expect(props.rows).toEqual([
      {
        id: 7,
        title: "Plan X",
        project: "Beta",
        relatedSuites: [
          { id: 21, title: "Suite 1", token: "suite-1", publicToken: "suite-1" },
          { id: 22, title: "Suite 2", token: "suite-2", publicToken: "suite-2" },
        ],
        projectRowSpan: 1,
      },
    ]);
  });

  it("limits assignee and developer options to self for non-admin users", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({
      id: 2,
      name: "Rina",
      email: "rina@example.com",
      role: "pm",
      company: "acme",
    });

    await ModulePage({
      params: Promise.resolve({ module: "bugs" }),
      searchParams: Promise.resolve({}),
    }).then((element) => renderToStaticMarkup(element));

    const props = getModuleWorkspaceProps();
    expect(props.relatedOptions!.suggestedDev).toEqual([
      { value: "Rina", label: "Rina (pm)" },
    ]);
    expect(props.relatedOptions!.assignee).toBeUndefined();
  });

  it("keeps full assignee options for admin users", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({
      id: 1,
      name: "Admin",
      email: "admin@example.com",
      role: "admin",
      company: "acme",
    });

    await ModulePage({
      params: Promise.resolve({ module: "tasks" }),
      searchParams: Promise.resolve({}),
    }).then((element) => renderToStaticMarkup(element));

    const props = getModuleWorkspaceProps();
    expect(props.relatedOptions!.assignee).toEqual([
      { value: "Rina", label: "Rina" },
      { value: "Budi", label: "Budi" },
    ]);
  });

  it("throws notFound for unknown modules", async () => {
    await expect(
      ModulePage({
        params: Promise.resolve({ module: "unknown" }),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("groups task rows by date and calculates dateRowSpan for daily tracking", async () => {
    mocks.getModuleRowsPage.mockResolvedValueOnce({
      rows: [
        { id: 1, title: "Task 1", startDate: "2026-04-29", endDate: "2026-04-29", project: "Alpha" },
        { id: 2, title: "Task 2", startDate: "2026-04-29", endDate: "2026-04-29", project: "Alpha" },
        { id: 3, title: "Task 3", startDate: "2026-04-28", endDate: "2026-04-28", project: "Beta" },
      ],
      total: 3,
    });

    const element = await ModulePage({
      params: Promise.resolve({ module: "tasks" }),
      searchParams: Promise.resolve({ page: "1" }),
    });

    renderToStaticMarkup(element);

    const props = getModuleWorkspaceProps();
    expect(props.rows).toHaveLength(3);
    expect(props.rows[0].dateRowSpan).toBe(2);
    expect(props.rows[1].dateRowSpan).toBe(0);
    expect(props.rows[2].dateRowSpan).toBe(1);
    expect(props.rows[0].date).toBe("Apr 29, 2026");
  });

  it("sets dateRowSpan to 1 when tasks are sorted by non-date columns", async () => {
    mocks.getModuleRowsPage.mockResolvedValueOnce({
      rows: [
        { id: 1, title: "Task 1", priority: "High", startDate: "2026-04-29", endDate: "2026-04-29" },
        { id: 2, title: "Task 2", priority: "Low", startDate: "2026-04-29", endDate: "2026-04-29" },
      ],
      total: 2,
    });

    const element = await ModulePage({
      params: Promise.resolve({ module: "tasks" }),
      searchParams: Promise.resolve({ sortBy: "priority", sortDir: "desc" }),
    });

    renderToStaticMarkup(element);

    const props = getModuleWorkspaceProps();
    expect(props.rows).toHaveLength(2);
    expect(props.rows[0].dateRowSpan).toBe(1);
    expect(props.rows[1].dateRowSpan).toBe(1);
  });

  it("groups work-logs by date, sorts times chronologically, and calculates dateRowSpan", async () => {
    mocks.getModuleRowsPage.mockResolvedValueOnce({
      rows: [
        { id: 1, date: "2026-11-04", startTime: "08:30", endTime: "10:40", project: "Enhancement" },
        { id: 2, date: "2026-11-04", startTime: "06:00", endTime: "08:30", project: "Asset" },
        { id: 3, date: "2026-11-04", startTime: "02:00", endTime: "05:20", project: "AuraCheck" },
        { id: 4, date: "2026-11-03", startTime: "08:40", endTime: "11:00", project: "Enhancement" },
        { id: 5, date: "2026-11-03", startTime: "06:00", endTime: "08:40", project: "Asset" },
      ],
      total: 5,
    });

    const element = await ModulePage({
      params: Promise.resolve({ module: "work-logs" }),
      searchParams: Promise.resolve({ page: "1" }),
    });

    renderToStaticMarkup(element);

    const props = getModuleWorkspaceProps();
    expect(props.rows).toHaveLength(5);
    // First date group: 2026-11-04, sorted chronologically: 02:00, 06:00, 08:30
    expect(props.rows[0].startTime).toBe("02:00");
    expect(props.rows[0].dateRowSpan).toBe(3);
    expect(props.rows[1].startTime).toBe("06:00");
    expect(props.rows[1].dateRowSpan).toBe(0);
    expect(props.rows[2].startTime).toBe("08:30");
    expect(props.rows[2].dateRowSpan).toBe(0);
    // Second date group: 2026-11-03, sorted chronologically: 06:00, 08:40
    expect(props.rows[3].startTime).toBe("06:00");
    expect(props.rows[3].dateRowSpan).toBe(2);
    expect(props.rows[4].startTime).toBe("08:40");
    expect(props.rows[4].dateRowSpan).toBe(0);
  });

  it("sets dateRowSpan to 1 when work-logs are sorted by non-date columns", async () => {
    mocks.getModuleRowsPage.mockResolvedValueOnce({
      rows: [
        { id: 1, date: "2026-11-04", startTime: "08:30", project: "Beta" },
        { id: 2, date: "2026-11-04", startTime: "06:00", project: "Alpha" },
      ],
      total: 2,
    });

    const element = await ModulePage({
      params: Promise.resolve({ module: "work-logs" }),
      searchParams: Promise.resolve({ sortBy: "project", sortDir: "asc" }),
    });

    renderToStaticMarkup(element);

    const props = getModuleWorkspaceProps();
    expect(props.rows).toHaveLength(2);
    expect(props.rows[0].dateRowSpan).toBe(1);
    expect(props.rows[1].dateRowSpan).toBe(1);
  });
});


