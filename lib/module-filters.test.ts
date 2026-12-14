import { describe, expect, it } from "vitest";
import {
  buildModuleFilterClause,
  extractModuleFiltersFromSearchParams,
} from "@/lib/module-filters";

describe("module-filters", () => {
  it("extracts active filter keys from searchParams and ignores empty or non-filter params", () => {
    const filters = extractModuleFiltersFromSearchParams({
      status: "open",
      severity: ["High", "Low"],
      priority: " P1 ",
      project: "VanApp",
      page: "2",
      q: "video",
      unknown: "ignored",
    });

    expect(filters).toEqual({
      status: "open",
      severity: "High",
      priority: "P1",
      project: "VanApp",
    });
  });

  it("ignores filter params when action=new (form prefill link)", () => {
    const filters = extractModuleFiltersFromSearchParams({
      action: "new",
      status: "open",
      project: "VanApp",
    });

    expect(filters).toEqual({});
  });

  it("combines multiple bug filters with AND and maps assignee to suggestedDev", () => {
    const { clause, params } = buildModuleFilterClause("bugs", {
      project: "VanApp",
      status: "open",
      severity: "high",
      priority: "P2",
      assignee: "chandra.lesmana",
    });

    expect(clause).toContain('LOWER(TRIM(COALESCE("project", \'\'))) = LOWER(?)');
    expect(clause).toContain('LOWER(TRIM(COALESCE("status", \'\'))) = LOWER(?)');
    expect(clause).toContain('LOWER(TRIM(COALESCE("severity", \'\'))) = LOWER(?)');
    expect(clause).toContain('LOWER(TRIM(COALESCE("priority", \'\'))) = LOWER(?)');
    expect(clause).toContain('LOWER(TRIM(COALESCE("suggestedDev", \'\'))) = LOWER(?)');
    expect(params).toEqual(["VanApp", "open", "high", "P2", "chandra.lesmana"]);
  });

  it("maps assignee column correctly for deployments, test-sessions, and tasks", () => {
    const dep = buildModuleFilterClause("deployments", {
      environment: "production",
      assignee: "dev-a",
    });
    expect(dep.clause).toContain('"environment"');
    expect(dep.clause).toContain('"developer"');
    expect(dep.params).toEqual(["production", "dev-a"]);

    const session = buildModuleFilterClause("test-sessions", {
      result: "passed",
      assignee: "qa-a",
    });
    expect(session.clause).toContain('"result"');
    expect(session.clause).toContain('"tester"');
    expect(session.params).toEqual(["passed", "qa-a"]);

    const task = buildModuleFilterClause("tasks", {
      status: "in_progress",
      priority: "P1",
      assignee: "eng-a",
    });
    expect(task.clause).toContain('"status"');
    expect(task.clause).toContain('"priority"');
    expect(task.clause).toContain('"assignee"');
    expect(task.params).toEqual(["in_progress", "P1", "eng-a"]);
  });

  it("supports test-suites alias ts with TestPlan EXISTS subqueries for project and testPlanLabel", () => {
    const res = buildModuleFilterClause(
      "test-suites",
      {
        project: "VanApp",
        testPlanLabel: "Release v2",
        status: "active",
      },
      "ts",
    );

    expect(res.clause).toContain('ts."testPlanId"');
    expect(res.clause).toContain('tp_proj."project"');
    expect(res.clause).toContain('tp_filter."title"');
    expect(res.clause).toContain('ts."status"');
    expect(res.params).toEqual(["VanApp", "Release v2", "active"]);
  });

  it("builds datePreset filters for work-logs and tasks", () => {
    const fixedNow = new Date("2026-12-14T12:00:00Z"); // Monday
    const today = buildModuleFilterClause("work-logs", { datePreset: "today", category: "Testing" }, undefined, fixedNow);
    expect(today.clause).toContain('"date"');
    expect(today.clause).toContain('"category"');
    expect(today.params).toEqual(["Testing", "2026-12-14"]);

    const week = buildModuleFilterClause("tasks", { datePreset: "this-week" }, undefined, fixedNow);
    expect(week.clause).toContain('"startDate"');
    expect(week.params).toEqual(["2026-12-14", "2026-12-20"]);

    const month = buildModuleFilterClause("deployments", { datePreset: "this-month" }, undefined, fixedNow);
    expect(month.params).toEqual(["2026-12"]);
  });

  it("ignores columns not valid for the given module", () => {
    const res = buildModuleFilterClause("work-logs", {
      severity: "critical",
      priority: "P0",
      project: "VanApp",
    });
    expect(res.clause).not.toContain('"severity"');
    expect(res.clause).not.toContain('"priority"');
    expect(res.clause).toContain('"project"');
    expect(res.params).toEqual(["VanApp"]);
  });
});
