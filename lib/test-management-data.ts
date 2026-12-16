import { db } from "@/lib/db";
import { codeFromId } from "@/lib/utils";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope, normalizeTestPlanRow, normalizeTestSuiteRow, normalizeTestCaseRow, toDatetime } from "@/lib/data-helpers";

async function selectAll(sqlStr: string, params: unknown[] = []): Promise<Array<Record<string, string | number | null>>> {
  return db.query<Record<string, string | number | null>>(sqlStr, params);
}

type ReadScope = {
  user: Awaited<ReturnType<typeof getCurrentUser>>;
  company: string;
  isAdmin: boolean;
  where: string;
  andWhere: string;
  params: (string | number)[];
  cacheScope: string;
};

type DetailCacheEntry<T> = { expiresAt: number; data: T };
const detailCache = new Map<string, DetailCacheEntry<unknown>>();

export function clearTestManagementCache() {
  detailCache.clear();
}

async function getReadScope(): Promise<ReadScope> {
  const user = await getCurrentUser();
  const scope = getAccessScope(user);
  return {
    user,
    company: scope.company,
    isAdmin: scope.isAdmin,
    where: scope.where,
    andWhere: scope.andWhere,
    params: scope.params,
    cacheScope: `${scope.company}|${scope.isAdmin ? "admin" : "user"}|${user ? "auth" : "public"}|${scope.workspaceId || ""}`,
  };
}

function getCached<T>(key: string): T | null {
  const entry = detailCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    detailCache.delete(key);
    return null;
  }
  return structuredClone(entry.data as T);
}

function setCached<T>(key: string, data: T, ttlMs = 15000): T {
  detailCache.set(key, { data, expiresAt: Date.now() + ttlMs });
  return structuredClone(data);
}

function cacheKey(prefix: string, scope: ReadScope, value: string) {
  return `${prefix}|${scope.cacheScope}|${value}`;
}

function groupCasesBySuite(rows: Array<Record<string, string | number | null>>) {
  const grouped: Record<string, Array<Record<string, unknown>>> = {};
  for (const row of rows) {
    const suiteId = String(row.testSuiteId ?? "");
    if (!suiteId) continue;
    const bucket = grouped[suiteId] ?? (grouped[suiteId] = []);
    bucket.push({
      ...normalizeTestCaseRow(row),
      code: codeFromId("TC", Number(row.id)),
    });
  }
  return grouped;
}

export async function getTestPlanByToken(token: string) {
  const scope = await getReadScope();
  const cached = getCached<ReturnType<typeof normalizeTestPlanRow> | null>(cacheKey("plan-token", scope, token));
  if (cached !== null) return cached;
  const item = await db.get(
    `SELECT id, company, "publicToken", title, project, sprint, scope, status, "startDate", "endDate", assignee, notes, "updatedAt" FROM "TestPlan" WHERE "publicToken" = ? AND "deletedAt" IS NULL ${scope.andWhere}`,
    [token, ...scope.params],
  ) as Record<string, unknown> | undefined;
  if (!item) return null;
  return setCached(cacheKey("plan-token", scope, token), normalizeTestPlanRow(item));
}

export async function getTestPlanById(planId: string | number) {
  const scope = await getReadScope();
  const id = String(planId ?? "").trim();
  if (!id) return null;
  const cached = getCached<ReturnType<typeof normalizeTestPlanRow> | null>(cacheKey("plan-id", scope, id));
  if (cached !== null) return cached;
  const item = await db.get(
    `SELECT id, company, "publicToken", title, project, sprint, scope, status, "startDate", "endDate", assignee, notes, "updatedAt" FROM "TestPlan" WHERE (CAST(id AS TEXT) = ? OR "publicToken" = ?) AND "deletedAt" IS NULL ${scope.andWhere}`,
    [id, id, ...scope.params],
  ) as Record<string, unknown> | undefined;
  if (!item) return null;
  return setCached(cacheKey("plan-id", scope, id), normalizeTestPlanRow(item));
}

export async function getTestSuitesByPlanId(planId: string, planToken?: string) {
  const scope = await getReadScope();
  const pId = String(planId ?? "").trim();
  const pToken = String(planToken ?? pId).trim();
  const cached = getCached<Array<ReturnType<typeof normalizeTestSuiteRow>>>(cacheKey("suites-plan", scope, `${pId}:${pToken}`));
  if (cached !== null) return cached;
  const rows = await selectAll(
    `SELECT id, company, "publicToken", "testPlanId", title, assignee, status, notes, "updatedAt" 
     FROM "TestSuite" 
     WHERE ("testPlanId" = ? OR (COALESCE(?, '') != '' AND "testPlanId" = ?)) AND "deletedAt" IS NULL ${scope.andWhere} 
     ORDER BY "updatedAt" DESC`,
    [pId, pToken, pToken, ...scope.params],
  );
  return setCached(cacheKey("suites-plan", scope, `${pId}:${pToken}`), rows.map((item) => normalizeTestSuiteRow(item)));
}

export async function getReleaseNotes() {
  const scope = await getReadScope();

  const bugs = await selectAll(
    `SELECT id, title, severity, status, "updatedAt" FROM "Bug" WHERE "status" IN ('fixed', 'closed') ${scope.andWhere} ORDER BY "updatedAt" DESC LIMIT 20`,
    scope.params,
  );
  const tasks = await selectAll(
    `SELECT id, title FROM "Task" WHERE "status" = 'completed' ${scope.andWhere} ORDER BY "updatedAt" DESC LIMIT 20`,
    scope.params,
  );

  return {
    fixedBugs: bugs.map((b) => ({ code: codeFromId("BUG", Number(b.id)), title: b.title, severity: b.severity })),
    completedTasks: tasks.map((t) => ({ code: codeFromId("TASK", Number(t.id)), title: t.title })),
  };
}
export async function getQualityTrend() {
  const scope = await getReadScope();

  const weeks = [];
  for (let i = 0; i < 4; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i * 7);
    const start = new Date(d);
    start.setDate(start.getDate() - 7);
    weeks.push({ label: `Week -${i}`, start: toDatetime(start), end: toDatetime(d) });
  }

  return Promise.all(
    weeks.reverse().map(async (w) => {
      const [bugsRes, fixedRes] = await Promise.all([
        db.get<{ count?: number }>(`SELECT COUNT(*) as count FROM "Bug" WHERE "createdAt" BETWEEN ? AND ? ${scope.andWhere}`, [w.start, w.end, ...scope.params]),
        db.get<{ count?: number }>(`SELECT COUNT(*) as count FROM "Bug" WHERE "status" = 'fixed' AND "updatedAt" BETWEEN ? AND ? ${scope.andWhere}`, [w.start, w.end, ...scope.params]),
      ]);
      return { label: w.label, bugs: Number(bugsRes?.count ?? 0), fixed: Number(fixedRes?.count ?? 0) };
    }),
  );
}

export async function getTestSuite(id: string | number) {
  const scope = await getReadScope();
  const sId = String(id ?? "").trim();
  if (!sId) return null;

  const item = await db.get(
    `SELECT id, company, "publicToken", "testPlanId", title, assignee, status, notes, "updatedAt" FROM "TestSuite" WHERE (CAST(id AS TEXT) = ? OR "publicToken" = ?) AND "deletedAt" IS NULL ${scope.andWhere}`,
    [sId, sId, ...scope.params],
  ) as Record<string, unknown> | undefined;
  if (!item) return null;
  return { ...item, code: codeFromId("SUITE", Number(item.id)) };
}

export async function getTestCasesByIdStrings(idStrings: string) {
  const scope = await getReadScope();
  const cacheId = idStrings.trim();
  const cached = getCached<Array<Record<string, unknown>>>(cacheKey("cases-by-suite", scope, cacheId));
  if (cached !== null) return cached;

  if (!cacheId) return [];
  const rows = await selectAll(
    `SELECT id, company, "publicToken", "testSuiteId", "tcId", "typeCase", "preCondition", "caseName", assignee, "testStep", "expectedResult", "actualResult", status, priority, evidence, "updatedAt"
     FROM "TestCase" WHERE "testSuiteId" = ? AND "deletedAt" IS NULL ${scope.andWhere} ORDER BY "id" ASC`,
    [cacheId, ...scope.params],
  );
  return setCached(cacheKey("cases-by-suite", scope, cacheId), rows.map((r) => ({ ...normalizeTestCaseRow(r), code: codeFromId("TC", Number(r.id)) })));
}

export async function getProjectData(projectName: string) {
  const scope = await getReadScope();

  const [plans, bugs, tasks, sessions, meetings] = await Promise.all([
    selectAll(`SELECT id, company, "publicToken", title, project, sprint, status, "updatedAt" FROM "TestPlan" WHERE project = ? AND "deletedAt" IS NULL ${scope.andWhere}`, [projectName, ...scope.params]),
    selectAll(`SELECT id, company, project, module, title, severity, status, "suggestedDev", "createdAt" FROM "Bug" WHERE project = ? AND "deletedAt" IS NULL ${scope.andWhere}`, [projectName, ...scope.params]),
    selectAll(`SELECT id, company, title, project, "relatedFeature", status, priority, description, assignee, "updatedAt" FROM "Task" WHERE project = ? AND "deletedAt" IS NULL ${scope.andWhere}`, [projectName, ...scope.params]),
    selectAll(`SELECT id, company, date, project, sprint, tester, scope, "totalCases", passed, failed, blocked, result, notes, "updatedAt" FROM "TestSession" WHERE project = ? AND "deletedAt" IS NULL ${scope.andWhere}`, [projectName, ...scope.params]),
    selectAll(`SELECT id, company, "publicToken", date, project, title, attendees, content, "actionItems", "updatedAt" FROM "MeetingNote" WHERE project = ? AND "deletedAt" IS NULL ${scope.andWhere} ORDER BY "date" DESC`, [projectName, ...scope.params]),
  ]);

  const planIds = plans.map((p) => String(p.id));
  let suites: Array<Record<string, string | number | null>> = [];
  if (planIds.length > 0) {
    const placeholders = planIds.map(() => "?").join(",");
    suites = await selectAll(
      `SELECT id, company, "publicToken", "testPlanId", title, assignee, status, notes, "updatedAt" FROM "TestSuite" WHERE "testPlanId" IN (${placeholders}) AND "deletedAt" IS NULL ${scope.andWhere}`,
      [...planIds, ...scope.params],
    );
  }

  const suiteIds = suites.map((s) => String(s.id));
  let cases: Array<Record<string, string | number | null>> = [];
  if (suiteIds.length > 0) {
    const placeholders = suiteIds.map(() => "?").join(",");
    cases = await selectAll(
      `SELECT id, company, "publicToken", "testSuiteId", "tcId", "typeCase", "preCondition", "caseName", assignee, "testStep", "expectedResult", "actualResult", status, priority, evidence, "category", "rationale", "maturity", "updatedAt" FROM "TestCase" WHERE "testSuiteId" IN (${placeholders}) AND "deletedAt" IS NULL ${scope.andWhere}`,
      [...suiteIds, ...scope.params],
    );
  }

  const totalCases = cases.length;
  const passed = cases.filter((c) => String(c.status).toLowerCase() === "passed").length;
  const failed = cases.filter((c) => String(c.status).toLowerCase() === "failed").length;
  const blocked = cases.filter((c) => String(c.status).toLowerCase() === "blocked").length;
  const pending = totalCases - passed - failed - blocked;

  const casesBySuite: Record<string, Array<Record<string, string | number | null>>> = {};
  for (const c of cases) {
    const sid = String(c.testSuiteId);
    if (!casesBySuite[sid]) casesBySuite[sid] = [];
    casesBySuite[sid].push(c);
  }

  const suitesWithStats = suites.map((s) => {
    const sc = casesBySuite[String(s.id)] || [];
    const sp = sc.filter((c) => String(c.status).toLowerCase() === "passed").length;
    const sf = sc.filter((c) => String(c.status).toLowerCase() === "failed").length;
    const sb = sc.filter((c) => String(c.status).toLowerCase() === "blocked").length;
    return {
      id: String(s.id),
      title: s.title,
      status: s.status,
      assignee: s.assignee || "",
      publicToken: s.publicToken || "",
      total: sc.length,
      passed: sp,
      failed: sf,
      blocked: sb,
      pending: sc.length - sp - sf - sb,
    };
  });

  const openStatuses = ["open", "in progress", "new", "reopen", "active"];
  const openBugs = bugs.filter((b) => openStatuses.includes(String(b.status).toLowerCase())).length;
  const openTasks = tasks.filter((t) => openStatuses.includes(String(t.status).toLowerCase())).length;

  return {
    projectName,
    plans: plans.map(normalizeTestPlanRow),
    bugs: bugs.map((b) => ({ ...b, code: codeFromId("BUG", Number(b.id)) })),
    tasks: tasks.map((t) => ({ ...t, code: codeFromId("TASK", Number(t.id)) })),
    sessions: sessions.map((s) => ({ ...s, code: codeFromId("SES", Number(s.id)) })),
    meetings: meetings.map((m) => ({ ...m, code: codeFromId("MEET", Number(m.id)) })),
    suites: suitesWithStats,
    stats: {
      totalPlans: plans.length,
      totalBugs: bugs.length,
      totalTasks: tasks.length,
      openBugs,
      openTasks,
      totalCases,
      passed,
      failed,
      blocked,
      pending,
      successRate: totalCases > 0 ? Math.round((passed / totalCases) * 100) : 0,
    },
  };
}

export async function getTestSuiteByToken(token: string) {
  const scope = await getReadScope();
  const cached = getCached<Record<string, unknown> | null>(cacheKey("suite-token", scope, token));
  if (cached !== null) return cached;
  const item = await db.get(
    `SELECT id, company, "publicToken", "testPlanId", title, assignee, status, notes, "updatedAt" FROM "TestSuite" WHERE ("publicToken" = ? OR CAST(id AS TEXT) = ?) AND "deletedAt" IS NULL ${scope.andWhere}`,
    [token, token, ...scope.params],
  ) as Record<string, unknown> | undefined;
  if (!item) return null;
  return setCached(cacheKey("suite-token", scope, token), item);
}

export async function getTestCasesByScenario(suiteId: string | number) {
  const scope = await getReadScope();
  const cached = getCached<Array<Record<string, string | number | null>>>(cacheKey("cases-suite", scope, String(suiteId)));
  if (cached !== null) return cached;
  const rows = await selectAll(
    `SELECT id, company, "publicToken", "testSuiteId", "tcId", "typeCase", "preCondition", "caseName", assignee, "testStep", "expectedResult", "actualResult", status, priority, evidence, "category", "rationale", "maturity", "updatedAt" FROM "TestCase" WHERE "testSuiteId" = CAST(? AS TEXT) AND "deletedAt" IS NULL ${scope.andWhere} ORDER BY id ASC`,
    [suiteId, ...scope.params],
  );
  return setCached(cacheKey("cases-suite", scope, String(suiteId)), rows);
}

export async function getTestCasesByScenarioIds(suiteIds: Array<string | number>) {
  const ids = suiteIds.map((id) => String(id)).filter(Boolean);
  if (ids.length === 0) return {};

  const scope = await getReadScope();
  const cacheId = ids.join(",");
  const cached = getCached<Record<string, Array<Record<string, unknown>>>>(cacheKey("cases-suite-batch", scope, cacheId));
  if (cached !== null) return cached;

  const rows = await selectAll(
    `SELECT id, company, "publicToken", "testSuiteId", "tcId", "typeCase", "preCondition", "caseName", assignee, "testStep", "expectedResult", "actualResult", status, priority, evidence, "category", "rationale", "maturity", "updatedAt" FROM "TestCase"
     WHERE "deletedAt" IS NULL
     ${scope.andWhere}
     AND "testSuiteId" IN (${ids.map(() => "CAST(? AS TEXT)").join(", ")})
     ORDER BY "testSuiteId" ASC, id ASC`,
    [...scope.params, ...ids],
  );
  return setCached(cacheKey("cases-suite-batch", scope, cacheId), groupCasesBySuite(rows));
}

export async function getPublicReportData(token: string) {
  const scope = await getReadScope();
  const cached = getCached<unknown>(cacheKey("public-report", scope, token));
  if (cached !== null) return cached;

  const planRaw = await db.get(
    `SELECT id, company, "publicToken", title, project, sprint, scope, status, "startDate", "endDate", assignee, notes, "updatedAt" FROM "TestPlan" WHERE "publicToken" = ? AND "deletedAt" IS NULL ${scope.andWhere}`,
    [token, ...scope.params],
  ) as Record<string, unknown> | undefined;
  if (!planRaw) return null;

  const plan = normalizeTestPlanRow(planRaw) as ReturnType<typeof normalizeTestPlanRow> & Record<string, unknown>;
  const planId = String(plan.id);

  const suitesRaw = await selectAll(
    `SELECT id, company, "publicToken", "testPlanId", title, assignee, status, notes, "updatedAt" FROM "TestSuite" WHERE ("testPlanId" = ? OR (COALESCE(?, '') != '' AND "testPlanId" = ?)) AND "deletedAt" IS NULL ${scope.andWhere} ORDER BY "updatedAt" DESC`,
    [planId, String(plan.publicToken || ""), String(plan.publicToken || ""), ...scope.params],
  );
  const suites = suitesRaw.map(normalizeTestSuiteRow);

  let scopedCaseIdSet: Set<string> | null = null;
  if (typeof plan.scope === "string" && plan.scope.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(plan.scope);
      if (Array.isArray(parsed.caseIds) && parsed.caseIds.length > 0) {
        scopedCaseIdSet = new Set(parsed.caseIds.map(String));
      }
    } catch {
      // not JSON
    }
  }

  const casesBySuiteId = await getTestCasesByScenarioIds(suites.map((suite) => suite.id));
  const suitesWithCases = suites.map((suite) => {
    const rawCases = casesBySuiteId[String(suite.id)] ?? [];
    const targetCases = scopedCaseIdSet
      ? rawCases.filter((c: Record<string, unknown>) => scopedCaseIdSet.has(String(c.id)))
      : rawCases;
    return {
      ...suite,
      cases: targetCases,
    };
  });

  const allCases = suitesWithCases.flatMap((s) => s.cases);
  const passed = allCases.filter((c) => String(c.status).toLowerCase() === "passed").length;
  const failed = allCases.filter((c) => String(c.status).toLowerCase() === "failed").length;
  const blocked = allCases.filter((c) => String(c.status).toLowerCase() === "blocked").length;
  const pending = allCases.filter((c) => String(c.status).toLowerCase() === "pending").length;

  // Sessions for all suites of this plan
  const suiteIds = suites.map((s) => String(s.id));
  let sessions: Array<Record<string, string | number | null>> = [];
  if (suiteIds.length > 0) {
    const placeholders = suiteIds.map(() => "?").join(",");
    sessions = await selectAll(
      `SELECT id, company, date, project, sprint, tester, scope, "totalCases", passed, failed, blocked, result, notes, "updatedAt" FROM "TestSession" WHERE "scope" IN (${placeholders}) AND "deletedAt" IS NULL ${scope.andWhere} ORDER BY "date" DESC LIMIT 15`,
      [...suites.map((s) => s.title), ...scope.params],
    );
  }

  // Bugs for this plan's project
  const bugs = plan.project
    ? await selectAll(
        `SELECT id, title, severity, status, project FROM "Bug" WHERE "project" = ? AND "deletedAt" IS NULL AND "status" NOT IN ('closed','fixed') ${scope.andWhere} ORDER BY "createdAt" DESC LIMIT 10`,
        [plan.project, ...scope.params],
      )
    : [];

  return setCached(cacheKey("public-report", scope, token), {
    plan,
    suites: suitesWithCases,
    stats: {
      total: allCases.length,
      passed,
      failed,
      blocked,
      pending,
      passRate: allCases.length > 0 ? Math.round((passed / allCases.length) * 100) : 0,
    },
    sessions: sessions.map((s) => ({
      id: Number(s.id),
      date: String(s.date ?? ""),
      tester: String(s.tester ?? ""),
      scope: String(s.scope ?? ""),
      totalCases: Number(s.totalCases ?? 0),
      passed: Number(s.passed ?? 0),
      failed: Number(s.failed ?? 0),
      blocked: Number(s.blocked ?? 0),
      result: String(s.result ?? ""),
    })),
    bugs: bugs.map((b) => ({
      id: Number(b.id),
      code: codeFromId("BUG", Number(b.id)),
      title: String(b.title ?? ""),
      severity: String(b.severity ?? ""),
      status: String(b.status ?? ""),
    })),
  });
}

export async function getAllTestCasesWithSuite() {
  const scope = await getReadScope();
  const cached = getCached<Array<Record<string, string | number | null>>>(cacheKey("all-test-cases", scope, "suite"));
  if (cached !== null) return cached;
  const tcWhere = scope.andWhere.replace(/\"company\"/g, 'tc."company"').replace(/\"workspaceId\"/g, 'tc."workspaceId"');

  const rows = await selectAll(
    `SELECT tc.*, ts.title AS "suiteTitle", ts."publicToken" AS "suiteToken", ts.status AS "suiteStatus",
            ts.assignee AS "suiteAssignee",
            tp.title AS "planTitle", tp.project AS "planProject"
     FROM "TestCase" tc
      LEFT JOIN "TestSuite" ts ON (CAST(ts.id AS TEXT) = tc."testSuiteId" OR (ts."publicToken" != '' AND ts."publicToken" = tc."testSuiteId")) AND ts."deletedAt" IS NULL
      LEFT JOIN "TestPlan" tp ON (CAST(tp.id AS TEXT) = ts."testPlanId" OR (tp."publicToken" != '' AND tp."publicToken" = ts."testPlanId")) AND tp."deletedAt" IS NULL
     WHERE tc."deletedAt" IS NULL${tcWhere}
     ORDER BY tc."createdAt" DESC, tc.id DESC`,
    scope.params,
  );

  return setCached(cacheKey("all-test-cases", scope, "suite"), rows.map((r) => ({
    ...normalizeTestCaseRow(r),
    suiteTitle: String(r.suiteTitle ?? ""),
    suiteToken: String(r.suiteToken ?? ""),
    suiteStatus: String(r.suiteStatus ?? ""),
    suiteAssignee: String(r.suiteAssignee ?? ""),
    planTitle: String(r.planTitle ?? ""),
    planProject: String(r.planProject ?? ""),
  })));
}

export async function getAllTestSuitesWithPlan() {
  const scope = await getReadScope();
  const cached = getCached<Array<Record<string, string | number | null>>>(cacheKey("all-test-suites", scope, "plan"));
  if (cached !== null) return cached;
  const tsWhere = scope.andWhere.replace(/\"company\"/g, 'ts."company"').replace(/\"workspaceId\"/g, 'ts."workspaceId"');

  const rows = await selectAll(
    `SELECT ts.id, ts.title, ts."publicToken", ts.status, ts.assignee, ts."testPlanId",
            tp.title AS "planTitle", tp.project AS "planProject"
     FROM "TestSuite" ts
      LEFT JOIN "TestPlan" tp ON (CAST(tp.id AS TEXT) = ts."testPlanId" OR (tp."publicToken" != '' AND tp."publicToken" = ts."testPlanId")) AND tp."deletedAt" IS NULL
     WHERE ts."deletedAt" IS NULL${tsWhere}
     ORDER BY ts."createdAt" DESC, ts.id DESC`,
    scope.params,
  );

  return setCached(cacheKey("all-test-suites", scope, "plan"), rows.map((r) => ({
    id: Number(r.id),
    title: String(r.title ?? ""),
    publicToken: String(r.publicToken ?? ""),
    status: String(r.status ?? "active"),
    assignee: String(r.assignee ?? ""),
    testPlanId: r.testPlanId != null ? String(r.testPlanId) : "",
    planTitle: String(r.planTitle ?? ""),
    planProject: String(r.planProject ?? ""),
  })));
}

export async function getTestPlansSummary() {
  const scope = await getReadScope();
  const cached = getCached<Array<{ id: number; title: string; project: string }>>(cacheKey("test-plans-summary", scope, "select"));
  if (cached !== null) return cached;
  const tpWhere = scope.andWhere.replace(/\"company\"/g, 'tp."company"').replace(/\"workspaceId\"/g, 'tp."workspaceId"');

  const rows = await selectAll(
    `SELECT tp.id, tp.title, tp.project
     FROM "TestPlan" tp
     WHERE tp."deletedAt" IS NULL${tpWhere}
     ORDER BY tp."createdAt" DESC, tp.id DESC`,
    scope.params,
  );

  return setCached(
    cacheKey("test-plans-summary", scope, "select"),
    rows.map((r) => ({
      id: Number(r.id),
      title: String(r.title ?? ""),
      project: String(r.project ?? ""),
    })),
  );
}

export async function getAllTestPlansWithStats() {
  const scope = await getReadScope();
  const tpWhere = scope.andWhere.replace(/"company"/g, 'tp."company"').replace(/"workspaceId"/g, 'tp."workspaceId"');

  const plans = await selectAll(
    `SELECT tp.id, tp.company, tp."publicToken", tp.title, tp.project, tp.sprint, tp.scope, tp.status, tp."startDate", tp."endDate", tp.assignee, tp.notes, tp."createdAt", tp."updatedAt"
     FROM "TestPlan" tp
     WHERE tp."deletedAt" IS NULL${tpWhere}
     ORDER BY tp."createdAt" DESC, tp.id DESC`,
    scope.params,
  );

  if (plans.length === 0) return [];

  const planIds = plans.map((p) => String(p.id));
  const placeholders = planIds.map(() => "?").join(",");
  const tsWhere = scope.andWhere.replace(/"company"/g, 'ts."company"').replace(/"workspaceId"/g, 'ts."workspaceId"');

  const suites = await selectAll(
    `SELECT ts.id, ts."publicToken", ts."testPlanId", ts.title, ts.status, ts.assignee
     FROM "TestSuite" ts
     WHERE ts."testPlanId" IN (${placeholders}) AND ts."deletedAt" IS NULL${tsWhere}`,
    [...planIds, ...scope.params],
  );

  const suiteIds = suites.map((s) => String(s.id));
  let cases: Array<Record<string, unknown>> = [];
  if (suiteIds.length > 0) {
    const suitePlaceholders = suiteIds.map(() => "?").join(",");
    const tcWhere = scope.andWhere.replace(/"company"/g, 'tc."company"').replace(/"workspaceId"/g, 'tc."workspaceId"');
    cases = await selectAll(
      `SELECT tc.id, tc."testSuiteId", tc.status, tc.priority
       FROM "TestCase" tc
       WHERE tc."testSuiteId" IN (${suitePlaceholders}) AND tc."deletedAt" IS NULL${tcWhere}`,
      [...suiteIds, ...scope.params],
    );
  }

  const casesBySuite = new Map<string, Array<Record<string, unknown>>>();
  for (const c of cases) {
    const sId = String(c.testSuiteId);
    if (!casesBySuite.has(sId)) casesBySuite.set(sId, []);
    casesBySuite.get(sId)!.push(c);
  }

  const suitesByPlan = new Map<string, Array<Record<string, unknown>>>();
  for (const s of suites) {
    const pId = String(s.testPlanId);
    if (!suitesByPlan.has(pId)) suitesByPlan.set(pId, []);
    suitesByPlan.get(pId)!.push(s);
  }

  return plans.map((p) => {
    const pId = String(p.id);
    const planSuites = suitesByPlan.get(pId) || [];
    let totalCases = 0;
    let passed = 0;
    let failed = 0;
    let blocked = 0;
    let pending = 0;

    for (const s of planSuites) {
      const suiteCases = casesBySuite.get(String(s.id)) || [];
      totalCases += suiteCases.length;
      for (const c of suiteCases) {
        const st = String(c.status || "").toLowerCase();
        if (st === "passed") passed++;
        else if (st === "failed") failed++;
        else if (st === "blocked") blocked++;
        else pending++;
      }
    }

    return {
      ...normalizeTestPlanRow(p),
      suiteCount: planSuites.length,
      caseCount: totalCases,
      passedCount: passed,
      failedCount: failed,
      blockedCount: blocked,
      pendingCount: pending,
      completionRate: totalCases > 0 ? Math.round(((passed + failed + blocked) / totalCases) * 100) : 0,
      suites: planSuites.map((s) => ({
        id: Number(s.id),
        publicToken: String(s.publicToken || ""),
        title: String(s.title || ""),
        status: String(s.status || "active"),
      })),
    };
  });
}
