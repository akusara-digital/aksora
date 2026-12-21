import { db } from "@/lib/db";
import { codeFromId } from "@/lib/utils";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope } from "@/lib/data-helpers";
import { selectAll, safeQuery } from "@/lib/data/data-dashboard-stats";

export type OverviewBugItem = {
  id: number;
  code: string;
  title: string;
  project: string;
  severity: "critical" | "high" | "medium" | "low";
  timeAgo: string;
};

export type OverviewTestRunItem = {
  id: number;
  code: string;
  project: string;
  passed: number;
  total: number;
  passRate: number;
  status: "passed" | "failed" | "in-progress";
};

export type OverviewActivityItem = {
  id: number;
  actor: string;
  initials: string;
  action: string;
  summary: string;
  entityType: "bug" | "test_run" | "test_case" | "task" | "comment";
  timeAgo: string;
};

export type OverviewProjectItem = {
  name: string;
  iconType: "camera" | "code" | "app";
  testCases: number;
  openBugs: number;
  testRuns: number;
  workLogMinutes: number;
  passRate: number;
  lastActivity: string;
};

export type OverviewWorkLogItem = {
  id: number;
  date: string;
  project: string;
  category: string;
  description: string;
  durationMinutes: number;
  assignee: string;
};

export type BugSeverityBreakdownData = {
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  resolved: number;
};

export type OverviewDashboardData = {
  kpis: {
    testCases: { value: number; change: string; isPositive: boolean; trend: number[] };
    testRuns: { value: number; change: string; isPositive: boolean; trend: number[] };
    openBugs: { value: number; change: string; isPositive: boolean; trend: number[] };
    activeTasks: { value: number; change: string; isPositive: boolean; trend: number[] };
  };
  executionTrend: Array<{
    date: string;
    passed: number;
    failed: number;
    blocked: number;
    notRun: number;
    loggedHours: number;
    bugsReported: number;
  }>;
  resultBreakdown: {
    total: number;
    passed: { count: number; percent: number };
    failed: { count: number; percent: number };
    blocked: { count: number; percent: number };
    notRun: { count: number; percent: number };
  };
  bugBreakdown: BugSeverityBreakdownData;
  recentWorkLogs: OverviewWorkLogItem[];
  recentBugs: OverviewBugItem[];
  todayTestRuns: OverviewTestRunItem[];
  teamActivity: OverviewActivityItem[];
  attentionNeeded: {
    openBugs: { total: number; critical: number };
    failedTestRuns: number;
    blockedCases: number;
  };
  projectOverview: OverviewProjectItem[];
};

function formatTimeAgo(dateInput?: string | Date | null): string {
  if (!dateInput) return "2 hours ago";
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return "2 hours ago";
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "just now";
  if (diffMins === 1) return "1 minute ago";
  if (diffMins < 60) return `${diffMins} minutes ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours === 1) return "1 hour ago";
  if (diffHours < 24) return `${diffHours} hours ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "1 day ago";
  if (diffDays < 30) return `${diffDays} days ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths === 1) return "1 month ago";
  return `${diffMonths} months ago`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return ((parts[0][0] || "") + (parts[1][0] || "")).toUpperCase();
  }
  return (name.slice(0, 2) || "QA").toUpperCase();
}

export async function getDashboardOverviewData(filterProject?: string): Promise<OverviewDashboardData> {
  const user = await getCurrentUser();
  const scope = getAccessScope(user);
  const normalizedProject = String(filterProject ?? "").trim();

  const companyWhere = scope.where;
  const companyAndWhere = scope.andWhere;
  const companyParams = scope.params;
  const projectAndWhere = normalizedProject
    ? `${scope.andWhere} AND LOWER("project") = LOWER(?)`
    : companyAndWhere;
  const projectParams = normalizedProject
    ? [...companyParams, normalizedProject]
    : companyParams;

  // 1. Fetch aggregate counts and status distributions
  const [
    totalCasesRow,
    casesByStatusRows,
    _recentCasesRows,
    totalBugsRow,
    critBugsRow,
    bugsBySeverityRows,
    resolvedBugsRow,
    recentBugsRows,
    totalTasksRow,
    totalSessionsRow,
    totalExecutionRunsRow,
    recentSessionsRows,
    recentExecutionRunsRows,
    recentActivityRows,
    projectsRows,
    trendRows,
    execTrendRows,
    workLogTrendRows,
    bugTrendRows,
    recentWorkLogsRows,
    realProjectsRows,
  ] = await Promise.all([
    safeQuery(db.get<{ count?: number | string }>(
      `SELECT COUNT(*) as count FROM "TestCase" WHERE "deletedAt" IS NULL${companyAndWhere}`,
      companyParams
    ), null),
    safeQuery(selectAll(
      `SELECT LOWER(COALESCE("status", '')) as status, COUNT(*) as count
       FROM "TestCase"
       WHERE "deletedAt" IS NULL${companyAndWhere}
       GROUP BY LOWER(COALESCE("status", ''))`,
      companyParams
    ), []),
    safeQuery(selectAll(
      `SELECT id, "caseName", priority, status, "createdAt"
       FROM "TestCase"
       WHERE "deletedAt" IS NULL${companyAndWhere}
       ORDER BY "createdAt" DESC LIMIT 10`,
      companyParams
    ), []),
    safeQuery(db.get<{ count?: number | string }>(
      `SELECT COUNT(*) as count FROM "Bug"
       WHERE LOWER(COALESCE("status", '')) NOT IN ('closed', 'resolved', 'fixed', 'rejected') AND "deletedAt" IS NULL${projectAndWhere}`,
      projectParams
    ), null),
    safeQuery(db.get<{ count?: number | string }>(
      `SELECT COUNT(*) as count FROM "Bug"
       WHERE LOWER(COALESCE("severity", '')) IN ('critical', 'p0')
         AND LOWER(COALESCE("status", '')) NOT IN ('closed', 'resolved', 'fixed', 'rejected')
         AND "deletedAt" IS NULL${projectAndWhere}`,
      projectParams
    ), null),
    safeQuery(selectAll(
      `SELECT LOWER(COALESCE("severity", 'medium')) as severity, COUNT(*) as count
       FROM "Bug"
       WHERE LOWER(COALESCE("status", '')) NOT IN ('closed', 'resolved', 'fixed', 'rejected')
         AND "deletedAt" IS NULL${projectAndWhere}
       GROUP BY LOWER(COALESCE("severity", 'medium'))`,
      projectParams
    ), []),
    safeQuery(db.get<{ count?: number | string }>(
      `SELECT COUNT(*) as count FROM "Bug"
       WHERE LOWER(COALESCE("status", '')) IN ('closed', 'resolved', 'fixed')
         AND "deletedAt" IS NULL${projectAndWhere}`,
      projectParams
    ), null),
    safeQuery(selectAll(
      `SELECT id, title, project, severity, priority, status, "createdAt"
       FROM "Bug"
       WHERE "deletedAt" IS NULL${projectAndWhere}
       ORDER BY "createdAt" DESC LIMIT 10`,
      projectParams
    ), []),
    safeQuery(db.get<{ count?: number | string }>(
      `SELECT COUNT(*) as count FROM "Task"
       WHERE LOWER(COALESCE("status", '')) NOT IN ('done', 'completed') AND "deletedAt" IS NULL${projectAndWhere}`,
      projectParams
    ), null),
    safeQuery(db.get<{ count?: number | string }>(
      `SELECT COUNT(*) as count FROM "TestSession"
       WHERE "deletedAt" IS NULL${projectAndWhere}`,
      projectParams
    ), null),
    safeQuery(db.get<{ count?: number | string }>(
      `SELECT COUNT(*) as count FROM "ExecutionRun"
       WHERE "deletedAt" IS NULL${companyAndWhere}`,
      companyParams
    ), null),
    safeQuery(selectAll(
      `SELECT id, date, project, tester, scope, "totalCases", passed, failed, blocked, result, "createdAt"
       FROM "TestSession"
       WHERE "deletedAt" IS NULL${projectAndWhere}
       ORDER BY "createdAt" DESC LIMIT 10`,
      projectParams
    ), []),
    safeQuery(selectAll(
      `SELECT id, "runNumber", "testSuiteId", status, tester, "totalCases", passed, failed, blocked, "createdAt"
       FROM "ExecutionRun"
       WHERE "deletedAt" IS NULL${companyAndWhere}
       ORDER BY "createdAt" DESC LIMIT 10`,
      companyParams
    ), []),
    safeQuery(selectAll(
      `SELECT id, "entityType", "entityId", action, summary, actor, "createdAt"
       FROM "ActivityLog"
       ${companyWhere}
       ORDER BY "createdAt" DESC LIMIT 10`,
      companyParams
    ), []),
    safeQuery(selectAll(
      `SELECT DISTINCT project FROM "TestPlan" WHERE COALESCE(project, '') != '' AND "deletedAt" IS NULL${companyAndWhere}
       UNION
       SELECT DISTINCT project FROM "Bug" WHERE COALESCE(project, '') != '' AND "deletedAt" IS NULL${companyAndWhere}
       UNION
       SELECT DISTINCT project FROM "Task" WHERE COALESCE(project, '') != '' AND "deletedAt" IS NULL${companyAndWhere}
       LIMIT 10`,
      [...companyParams, ...companyParams, ...companyParams]
    ), []),
    safeQuery(selectAll(
      `SELECT COALESCE(NULLIF(date, ''), TO_CHAR("createdAt", 'YYYY-MM-DD')) as day,
              SUM(CAST(NULLIF(COALESCE(passed, '0'), '') AS INTEGER)) as passed,
              SUM(CAST(NULLIF(COALESCE(failed, '0'), '') AS INTEGER)) as failed,
              SUM(CAST(NULLIF(COALESCE(blocked, '0'), '') AS INTEGER)) as blocked,
              SUM(CAST(NULLIF(COALESCE("totalCases", '0'), '') AS INTEGER)) as total
       FROM "TestSession"
       WHERE "deletedAt" IS NULL AND COALESCE(date, '') != '' ${projectAndWhere}
       GROUP BY COALESCE(NULLIF(date, ''), TO_CHAR("createdAt", 'YYYY-MM-DD'))
       ORDER BY day DESC
       LIMIT 30`,
      projectParams
    ), []),
    safeQuery(selectAll(
      `SELECT TO_CHAR("createdAt", 'YYYY-MM-DD') as day,
              SUM(COALESCE("passed", 0)) as passed,
              SUM(COALESCE("failed", 0)) as failed,
              SUM(COALESCE("blocked", 0)) as blocked,
              SUM(COALESCE("totalCases", 0)) as total
       FROM "ExecutionRun"
       WHERE "deletedAt" IS NULL${companyAndWhere}
       GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD')
       ORDER BY day DESC
       LIMIT 30`,
      companyParams
    ), []),
    safeQuery(selectAll(
      `SELECT COALESCE(NULLIF(date, ''), TO_CHAR("createdAt", 'YYYY-MM-DD')) as day,
              COALESCE(SUM("durationMinutes"), 0) as minutes
       FROM "WorkLog"
       WHERE "deletedAt" IS NULL${projectAndWhere}
       GROUP BY COALESCE(NULLIF(date, ''), TO_CHAR("createdAt", 'YYYY-MM-DD'))
       ORDER BY day DESC
       LIMIT 30`,
      projectParams
    ), []),
    safeQuery(selectAll(
      `SELECT TO_CHAR("createdAt", 'YYYY-MM-DD') as day,
              COUNT(*) as count
       FROM "Bug"
       WHERE "deletedAt" IS NULL${projectAndWhere}
       GROUP BY TO_CHAR("createdAt", 'YYYY-MM-DD')
       ORDER BY day DESC
       LIMIT 30`,
      projectParams
    ), []),
    safeQuery(selectAll(
      `SELECT id, date, project, category, description, "durationMinutes", assignee
       FROM "WorkLog"
       WHERE "deletedAt" IS NULL${projectAndWhere}
       ORDER BY date DESC, id DESC LIMIT 6`,
      projectParams
    ), []),
    safeQuery(selectAll(
      `SELECT p.name as project,
             (SELECT COUNT(*) FROM "TestCase" tc
              JOIN "TestSuite" ts ON CAST(ts.id AS TEXT) = CAST(tc."testSuiteId" AS TEXT)
              LEFT JOIN "TestPlan" tp ON CAST(tp.id AS TEXT) = CAST(ts."testPlanId" AS TEXT)
              WHERE (ts."projectId" = p.id OR LOWER(tp.project) = LOWER(p.name)) AND tc."workspaceId" = p."workspaceId" AND tc."deletedAt" IS NULL) as test_cases,
             (SELECT COUNT(*) FROM "Bug" b WHERE LOWER(b.project) = LOWER(p.name) AND b."workspaceId" = p."workspaceId" AND b."deletedAt" IS NULL AND LOWER(COALESCE(b.status, '')) NOT IN ('closed', 'fixed', 'resolved', 'rejected')) as open_bugs,
             ((SELECT COUNT(*) FROM "TestSession" ts WHERE LOWER(ts.project) = LOWER(p.name) AND ts."workspaceId" = p."workspaceId" AND ts."deletedAt" IS NULL)
              + (SELECT COUNT(*) FROM "ExecutionRun" er
                 JOIN "TestSuite" ts2 ON ts2.id = er."testSuiteId"
                 LEFT JOIN "TestPlan" tp2 ON CAST(tp2.id AS TEXT) = CAST(ts2."testPlanId" AS TEXT)
                 WHERE (ts2."projectId" = p.id OR LOWER(tp2.project) = LOWER(p.name)) AND er."workspaceId" = p."workspaceId" AND er."deletedAt" IS NULL)) as test_runs,
             (SELECT COALESCE(SUM(w."durationMinutes"), 0) FROM "WorkLog" w WHERE (w."projectId" = p.id OR LOWER(w.project) = LOWER(p.name)) AND w."workspaceId" = p."workspaceId" AND w."deletedAt" IS NULL) as work_log_minutes
      FROM "Project" p
      WHERE p."deletedAt" IS NULL ${companyAndWhere}
      ORDER BY open_bugs DESC, work_log_minutes DESC, test_cases DESC
      LIMIT 6`,
      companyParams
    ), []),
  ]);
  const rawTotalCases = Number(totalCasesRow?.count ?? 0);
  const totalCases = rawTotalCases;

  // Breakdown of Test Cases: passed, failed, blocked, notRun
  let passedCount = 0;
  let failedCount = 0;
  let blockedCount = 0;
  let notRunCount = 0;

  if (rawTotalCases > 0 && casesByStatusRows.length > 0) {
    for (const row of casesByStatusRows) {
      const st = String(row.status || "").toLowerCase();
      const cnt = Number(row.count || 0);
      if (st === "passed" || st === "pass" || st === "success") {
        passedCount += cnt;
      } else if (st === "failed" || st === "fail") {
        failedCount += cnt;
      } else if (st === "blocked") {
        blockedCount += cnt;
      } else {
        notRunCount += cnt;
      }
    }
  }

  const breakdownSum = passedCount + failedCount + blockedCount + notRunCount;
  const resultBreakdown = {
    total: rawTotalCases,
    passed: { count: passedCount, percent: breakdownSum > 0 ? Math.round((passedCount / breakdownSum) * 100) : 0 },
    failed: { count: failedCount, percent: breakdownSum > 0 ? Math.round((failedCount / breakdownSum) * 100) : 0 },
    blocked: { count: blockedCount, percent: breakdownSum > 0 ? Math.round((blockedCount / breakdownSum) * 100) : 0 },
    notRun: { count: notRunCount, percent: breakdownSum > 0 ? Math.round((notRunCount / breakdownSum) * 100) : 0 },
  };

  const rawSessionCount = Number(totalSessionsRow?.count ?? 0);
  const rawExecutionRunCount = Number(totalExecutionRunsRow?.count ?? 0);
  const totalTestRuns = rawSessionCount + rawExecutionRunCount;

  const rawOpenBugs = Number(totalBugsRow?.count ?? 0);
  const openBugsCount = rawOpenBugs;
  const criticalBugsCount = Number(critBugsRow?.count ?? 0);

  const rawActiveTasks = Number(totalTasksRow?.count ?? 0);
  const activeTasksCount = rawActiveTasks;

  const kpis = {
    testCases: {
      value: totalCases,
      change: `${totalCases} total cases`,
      isPositive: true,
      trend: [totalCases, totalCases, totalCases],
    },
    testRuns: {
      value: totalTestRuns,
      change: `${totalTestRuns} runs executed`,
      isPositive: true,
      trend: [totalTestRuns, totalTestRuns, totalTestRuns],
    },
    openBugs: {
      value: openBugsCount,
      change: criticalBugsCount > 0 ? `${criticalBugsCount} critical` : "Tracked",
      isPositive: openBugsCount === 0,
      trend: [openBugsCount, openBugsCount, openBugsCount],
    },
    activeTasks: {
      value: activeTasksCount,
      change: "Active sprints",
      isPositive: true,
      trend: [activeTasksCount, activeTasksCount, activeTasksCount],
    },
  };

  // Bug severity breakdown
  const bugBreakdown: BugSeverityBreakdownData = {
    total: openBugsCount,
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    resolved: Number(resolvedBugsRow?.count ?? 0),
  };
  for (const row of bugsBySeverityRows || []) {
    const sev = String(row.severity || "medium").toLowerCase();
    const cnt = Number(row.count || 0);
    if (sev === "critical" || sev === "p0") bugBreakdown.critical += cnt;
    else if (sev === "high" || sev === "p1") bugBreakdown.high += cnt;
    else if (sev === "low" || sev === "p3") bugBreakdown.low += cnt;
    else bugBreakdown.medium += cnt;
  }

  // Real 7-30 day trend (merged TestSession + ExecutionRun + WorkLog hours + Bugs reported)
  const mergedTrendMap = new Map<
    string,
    { passed: number; failed: number; blocked: number; total: number; loggedMinutes: number; bugsReported: number }
  >();
  const ensureDay = (dayKey: string) =>
    mergedTrendMap.get(dayKey) || { passed: 0, failed: 0, blocked: 0, total: 0, loggedMinutes: 0, bugsReported: 0 };

  for (const r of [...(trendRows || []), ...(execTrendRows || [])]) {
    const dayKey = String(r.day || "").slice(0, 10);
    if (!dayKey) continue;
    const prev = ensureDay(dayKey);
    const passed = Number(r.passed || 0);
    const failed = Number(r.failed || 0);
    const blocked = Number(r.blocked || 0);
    const total = Number(r.total || passed + failed + blocked);
    mergedTrendMap.set(dayKey, {
      ...prev,
      passed: prev.passed + passed,
      failed: prev.failed + failed,
      blocked: prev.blocked + blocked,
      total: prev.total + total,
    });
  }
  for (const r of workLogTrendRows || []) {
    const dayKey = String(r.day || "").slice(0, 10);
    if (!dayKey) continue;
    const prev = ensureDay(dayKey);
    mergedTrendMap.set(dayKey, {
      ...prev,
      loggedMinutes: prev.loggedMinutes + Number(r.minutes || 0),
    });
  }
  for (const r of bugTrendRows || []) {
    const dayKey = String(r.day || "").slice(0, 10);
    if (!dayKey) continue;
    const prev = ensureDay(dayKey);
    mergedTrendMap.set(dayKey, {
      ...prev,
      bugsReported: prev.bugsReported + Number(r.count || 0),
    });
  }

  let executionTrend = Array.from(mergedTrendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-30)
    .map(([dayKey, counts]) => {
      const d = new Date(dayKey);
      const label = !isNaN(d.getTime())
        ? d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })
        : dayKey;
      return {
        date: label,
        passed: counts.passed,
        failed: counts.failed,
        blocked: counts.blocked,
        notRun: Math.max(0, counts.total - counts.passed - counts.failed - counts.blocked),
        loggedHours: Math.round((counts.loggedMinutes / 60) * 10) / 10,
        bugsReported: counts.bugsReported,
      };
    });

  if (executionTrend.length === 0) {
    const now = new Date();
    executionTrend = Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (6 - i));
      return {
        date: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
        passed: 0,
        failed: 0,
        blocked: 0,
        notRun: 0,
        loggedHours: 0,
        bugsReported: 0,
      };
    });
  }

  const recentWorkLogs: OverviewWorkLogItem[] = (recentWorkLogsRows || []).map((r) => ({
    id: Number(r.id),
    date: String(r.date || ""),
    project: String(r.project || "General"),
    category: String(r.category || "Work"),
    description: String(r.description || "Daily work log"),
    durationMinutes: Number(r.durationMinutes || 0),
    assignee: String(r.assignee || user?.name || ""),
  }));

  // Recent Bugs (real only)
  const recentBugs: OverviewBugItem[] = (recentBugsRows || []).slice(0, 5).map((r) => {
    const sev = String(r.severity || "medium").toLowerCase();
    const validSev = (sev === "critical" || sev === "high" || sev === "low") ? sev : "medium";
    return {
      id: Number(r.id),
      code: codeFromId("BUG", Number(r.id)),
      title: String(r.title || "Bug issue"),
      project: String(r.project || "Default"),
      severity: validSev as "critical" | "high" | "medium" | "low",
      timeAgo: formatTimeAgo(r.createdAt ? String(r.createdAt) : null),
    };
  });

  const runCandidates = [...(recentSessionsRows || []), ...(recentExecutionRunsRows || [])];
  const todayTestRuns: OverviewTestRunItem[] = runCandidates.slice(0, 5).map((r, i) => {
    const passed = Number(r.passed ?? 0);
    const total = Number(r.totalCases ?? 1) || 1;
    const rate = total > 0 ? Math.round((passed / total) * 100) : 100;
    const isPass = rate >= 70;
    return {
      id: Number(r.id || i + 1),
      code: `RUN-${String(r.id || i + 1).padStart(3, "0")}`,
      project: String(r.project || "Default"),
      passed,
      total,
      passRate: rate,
      status: isPass ? "passed" : "failed",
    };
  });

  // Team Activity (real only)
  const teamActivity: OverviewActivityItem[] = (recentActivityRows || []).slice(0, 5).map((r, i) => {
    const actorName = String(r.actor || user?.name || "User");
    const summaryText = String(r.summary || `${r.action} ${r.entityType}`);
    const entType = String(r.entityType || "").toLowerCase();
    let normType: "bug" | "test_run" | "test_case" | "task" | "comment" = "bug";
    if (entType.includes("run") || entType.includes("session")) normType = "test_run";
    else if (entType.includes("case")) normType = "test_case";
    else if (entType.includes("task")) normType = "task";
    else if (entType.includes("comment")) normType = "comment";

    return {
      id: Number(r.id || i + 1),
      actor: actorName,
      initials: getInitials(actorName),
      action: String(r.action || "created"),
      summary: summaryText,
      entityType: normType,
      timeAgo: formatTimeAgo(r.createdAt ? String(r.createdAt) : null),
    };
  });

  // Attention Needed (pure counts from real data)
  const failedRunsCount = todayTestRuns.filter((r) => r.status === "failed").length;
  const blockedCasesCount = blockedCount;
  const attentionNeeded = {
    openBugs: { total: openBugsCount, critical: criticalBugsCount },
    failedTestRuns: failedRunsCount,
    blockedCases: blockedCasesCount,
  };

  let projectOverview: OverviewProjectItem[] = [];
  if (realProjectsRows && realProjectsRows.length > 0) {
    projectOverview = realProjectsRows.map((r) => {
      const tcCount = Number(r.test_cases || 0);
      const bugCount = Number(r.open_bugs || 0);
      const runCount = Number(r.test_runs || 0);
      const workLogMinutes = Number(r.work_log_minutes || 0);
      return {
        name: String(r.project),
        iconType: "code",
        testCases: tcCount,
        openBugs: bugCount,
        testRuns: runCount,
        workLogMinutes,
        passRate: bugCount === 0 ? 100 : Math.max(50, Math.round(100 - (bugCount * 5))),
        lastActivity: "Active",
      };
    });
  } else {
    const projectNames = (projectsRows || []).map((r) => String(r.project)).filter(Boolean);
    projectOverview = projectNames.slice(0, 6).map((name) => ({
      name,
      iconType: "code",
      testCases: 0,
      openBugs: 0,
      testRuns: 0,
      workLogMinutes: 0,
      passRate: 100,
      lastActivity: "Active",
    }));
  }
  return {
    kpis,
    executionTrend,
    resultBreakdown,
    bugBreakdown,
    recentWorkLogs,
    recentBugs,
    todayTestRuns,
    teamActivity,
    attentionNeeded,
    projectOverview,
  };
}
