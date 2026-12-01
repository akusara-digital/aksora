import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { buildScopedCondition, getAccessScope } from "@/lib/data-helpers";
import { filterAccessibleProjects } from "@/lib/project-access";
import { normalizeRole, getRoleLabel } from "@/lib/roles";

/**
 * Clamp a value to [min, max].
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Compute the Quality Health Score as a weighted composite.
 * Formula: Math.floor(0.4 * clamp(resolutionRate, 0, 100) + 0.3 * clamp(inverseCriticalRatio, 0, 100) + 0.3 * clamp(testPassRate, 0, 100))
 * Null inputs are treated as 0. Result is always an integer in [0, 100].
 */
export function computeQualityHealthScore(
  resolutionRate: number | null,
  inverseCriticalRatio: number | null,
  testPassRate: number | null
): number {
  const r = clamp(resolutionRate ?? 0, 0, 100);
  const i = clamp(inverseCriticalRatio ?? 0, 0, 100);
  const t = clamp(testPassRate ?? 0, 0, 100);
  return Math.floor(0.4 * r + 0.3 * i + 0.3 * t);
}

/**
 * Compute resolution rate as a percentage.
 * Returns null when created is 0 (N/A case).
 */
export function computeResolutionRate(resolved: number, created: number): number | null {
  if (created === 0) return null;
  return Math.round((resolved / created) * 100);
}

/**
 * Compute resolution rate delta (current - previous).
 * Returns null if either rate is null.
 */
export function computeResolutionRateDelta(
  current: number | null,
  previousWeek: number | null
): number | null {
  if (current === null || previousWeek === null) return null;
  return current - previousWeek;
}

export async function selectAll(sqlStr: string, params: unknown[] = []): Promise<Array<Record<string, string | number | null>>> {
  return db.query<Record<string, string | number | null>>(sqlStr, params);
}

/**
 * Wraps a promise so it never rejects - returns fallback on error.
 * Used for graceful degradation in dashboard queries.
 */
export async function safeQuery<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[dashboard] query failed gracefully:", err instanceof Error ? err.message : err);
    }
    return fallback;
  }
}

type DashboardCacheEntry = { expiresAt: number; data: unknown };
export const dashboardCache = new Map<string, DashboardCacheEntry>();
export const dashboardProjectsCache = new Map<string, DashboardCacheEntry>();

export function dashboardCacheKey(company: string, isAdmin: boolean, role: string, projectFilter: string, workspaceId?: number | null) {
  return [company, isAdmin ? "admin" : "user", role, projectFilter || "__all__", workspaceId ?? "__none__"].join("|");
}

export function invalidateDashboardCache(company?: string) {
  if (!company) {
    dashboardCache.clear();
    dashboardProjectsCache.clear();
    return;
  }
  const prefix = `${company}|`;
  for (const key of dashboardCache.keys()) {
    if (key.startsWith(prefix)) dashboardCache.delete(key);
  }
  for (const key of dashboardProjectsCache.keys()) {
    if (key.startsWith(prefix)) dashboardProjectsCache.delete(key);
  }
}

export async function getBugSeverityCounts(company: string, isAdmin: boolean, workspaceId?: number | null): Promise<{ critical: number; high: number; medium: number; low: number }> {
  const { clause: andCompany, params } = buildScopedCondition(isAdmin, workspaceId, company);

  const rows = await selectAll(
    `SELECT LOWER(COALESCE("severity", '')) as sev, COUNT(*) as count
     FROM "Bug"
     WHERE "status" NOT IN ('closed', 'resolved', 'fixed', 'rejected')${andCompany}
     GROUP BY LOWER(COALESCE("severity", ''))`,
    params,
  );

  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const row of rows) {
    const sev = String(row.sev ?? "").trim().toLowerCase();
    if (sev === "critical" || sev === "p0") counts.critical += Number(row.count ?? 0);
    else if (sev === "high" || sev === "p1") counts.high += Number(row.count ?? 0);
    else if (sev === "medium" || sev === "p2") counts.medium += Number(row.count ?? 0);
    else if (sev === "low" || sev === "p3") counts.low += Number(row.count ?? 0);
  }
  return counts;
}

/**
 * Get test pass rate: (passed / total executed tests) * 100.
 * Returns null when total executed tests is 0.
 */
export async function getTestPassRate(company: string, isAdmin: boolean, workspaceId?: number | null): Promise<number | null> {
  const { clause: andCompany, params } = buildScopedCondition(isAdmin, workspaceId, company);

  const row = await db.get<{ totalPassed: number | string | null; totalExecuted: number | string | null }>(
    `SELECT
       COALESCE(SUM(CAST("passed" AS INTEGER)), 0) AS "totalPassed",
       COALESCE(SUM(CAST("totalCases" AS INTEGER)), 0) AS "totalExecuted"
     FROM "TestSession"
     WHERE "deletedAt" IS NULL${andCompany}`,
    params,
  );

  const totalPassed = Number(row?.totalPassed ?? 0);
  const totalExecuted = Number(row?.totalExecuted ?? 0);

  if (totalExecuted === 0) return null;
  return Math.round((totalPassed / totalExecuted) * 100);
}

export async function getDashboardProjects() {
  const user = await getCurrentUser();
  if (!user) return [] as string[];

  const { company, isAdmin, andWhere, params } = getAccessScope(user);
  const cacheKey = `${company}|${isAdmin ? "admin" : `user:${user.id}`}`;
  const cached = dashboardProjectsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return structuredClone(cached.data as string[]);
  }

  const allScopedProjects = await db.query(
    `SELECT "id", "name", COALESCE("accessMode", 'workspace') as "accessMode"
     FROM "Project"
     WHERE "deletedAt" IS NULL${andWhere}`,
    params,
  ) as Array<{ id: number; name: string; accessMode: string }>;
  const accessibleProjects = await filterAccessibleProjects(user, allScopedProjects);
  const accessibleIds = new Set(accessibleProjects.map((p) => p.id));
  const hiddenProjectNames = new Set(
    allScopedProjects.filter((p) => !accessibleIds.has(p.id)).map((p) => p.name),
  );

  const rows = await db.query(
    `SELECT DISTINCT name as project FROM "Project" WHERE "deletedAt" IS NULL AND "status" = 'active'${andWhere}
     UNION
     SELECT DISTINCT project FROM "TestPlan" WHERE COALESCE(project, '') != '' AND "deletedAt" IS NULL${andWhere}
     UNION
     SELECT DISTINCT project FROM "Bug" WHERE COALESCE(project, '') != ''${andWhere}
     UNION
     SELECT DISTINCT project FROM "Task" WHERE COALESCE(project, '') != ''${andWhere}
     ORDER BY project ASC`,
    [...params, ...params, ...params, ...params],
  ) as Array<{ project: string }>;

  const projects = rows
    .map((row) => String(row.project))
    .filter((name) => !hiddenProjectNames.has(name));
  dashboardProjectsCache.set(cacheKey, { data: projects, expiresAt: Date.now() + 60000 });
  return projects;
}

const optionsCache = new Map<string, { data: unknown; expiresAt: number }>();

export async function getProjectOptions() {
  const user = await getCurrentUser();
  const { andWhere, params } = getAccessScope(user);
  const cacheKey = `project-opts:${user?.id ?? "anon"}:${andWhere}:${JSON.stringify(params)}`;
  const cached = optionsCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data as Array<{ value: string; label: string }>;
  }

  const projectRows = (await selectAll(
    `SELECT "id", "name" as value, "name" as label, "key", COALESCE("accessMode", 'workspace') as "accessMode"
     FROM "Project"
     WHERE "deletedAt" IS NULL AND "status" = 'active'${andWhere}
     ORDER BY "name" ASC`,
    params,
  )) as Array<{ id: number; value: unknown; label: unknown; key: unknown; accessMode: string }>;
  if (projectRows.length > 0) {
    const visibleRows = await filterAccessibleProjects(user, projectRows);
    const result = visibleRows.map((r) => ({
      value: String(r.value ?? ""),
      label: r.key ? `[${String(r.key)}] ${String(r.label ?? "")}` : String(r.label ?? ""),
    }));
    optionsCache.set(cacheKey, { data: result, expiresAt: Date.now() + 30000 });
    return result;
  }
  const rows = await selectAll(
    `SELECT DISTINCT "project" as value FROM "TestPlan"
     WHERE COALESCE("project", '') != '' AND "deletedAt" IS NULL${andWhere}
     ORDER BY "project" ASC`,
    params,
  );
  const result = rows.map((row) => ({ value: String(row.value ?? ""), label: String(row.value ?? "") }));
  optionsCache.set(cacheKey, { data: result, expiresAt: Date.now() + 30000 });
  return result;
}

export async function getBacklogOptions() {
  const { andWhere, params } = getAccessScope(await getCurrentUser());
  const cacheKey = `backlog-opts:${andWhere}:${JSON.stringify(params)}`;
  const cached = optionsCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data as Array<{ value: string; label: string }>;
  }

  const rows = await selectAll(
    `SELECT id, title, "project"
     FROM "TestPlan"
     WHERE COALESCE(title, '') != '' AND "deletedAt" IS NULL${andWhere}
     ORDER BY "updatedAt" DESC`,
    params,
  );
  const result = rows.map((row) => ({
    value: String(row.title ?? ""),
    label: row.project ? `${String(row.title ?? "")} (${String(row.project ?? "")})` : String(row.title ?? ""),
  }));
  optionsCache.set(cacheKey, { data: result, expiresAt: Date.now() + 30000 });
  return result;
}

export async function getAssigneeOptions() {
  const user = await getCurrentUser();
  const scope = getAccessScope(user);
  const { andWhere, params, workspaceId, isAdmin: isSuperAdmin } = scope;
  const currentUserName = String(user?.name ?? "").trim().toLowerCase();
  const currentUserEmail = String(user?.email ?? "").trim().toLowerCase();
  const cacheKey = `assignee-opts:${workspaceId ?? ""}:${andWhere}:${JSON.stringify(params)}:${currentUserName}`;
  const cached = optionsCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data as Array<{ value: string; label: string; role?: string }>;
  }

  const userRows = await selectAll(
    `SELECT DISTINCT COALESCE(NULLIF(TRIM("name"), ''), "email") as value, "email", "role"
     FROM "User"
     WHERE (COALESCE("name", '') != '' OR COALESCE("email", '') != '') AND "deletedAt" IS NULL
     ${andWhere}
     ORDER BY value ASC`,
    params,
  );

  const memberRows = workspaceId
    ? await selectAll(
        `SELECT DISTINCT COALESCE(NULLIF(TRIM(u."name"), ''), u."email") as value, u."email", COALESCE(NULLIF(TRIM(wm."role"), ''), u."role") as role
         FROM "WorkspaceMembership" wm
         INNER JOIN "User" u ON u."id" = wm."userId"
         WHERE wm."workspaceId" = ?
           AND COALESCE(wm."status", 'active') = 'active'
           AND u."deletedAt" IS NULL
           AND (COALESCE(u."name", '') != '' OR COALESCE(u."email", '') != '')
         ORDER BY value ASC`,
        [workspaceId],
      )
    : [];

  const deduped = new Map<string, { value: string; label: string; role?: string; isSelf: boolean }>();
  for (const row of [...userRows, ...memberRows]) {
    const name = String(row.value ?? "").trim();
    if (!name) continue;
    const role = normalizeRole(String(row.role ?? "").trim());
    if (role === "superadmin" && !isSuperAdmin) continue;
    const email = String(row.email ?? "").trim().toLowerCase();
    const isSelf = Boolean(
      (currentUserName && name.toLowerCase() === currentUserName) ||
      (currentUserEmail && email === currentUserEmail),
    );
    const key = name.toLowerCase();
    if (!deduped.has(key)) {
      const baseLabel = role ? `${name} (${getRoleLabel(role)})` : name;
      deduped.set(key, {
        value: name,
        label: isSelf ? `${baseLabel} — You` : baseLabel,
        role,
        isSelf,
      });
    }
  }

  const result = Array.from(deduped.values())
    .sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      return a.value.localeCompare(b.value);
    })
    .map(({ value, label, role }) => ({ value, label, role }));

  optionsCache.set(cacheKey, { data: result, expiresAt: Date.now() + 30000 });
  return result;
}

export async function getTestPlanReferenceRows() {
  const { andWhere, params: qParams } = getAccessScope(await getCurrentUser());
  const rows = await selectAll(
    `SELECT "id", "title", "project", "publicToken", "sprint", "updatedAt"
     FROM "TestPlan"
     WHERE "deletedAt" IS NULL ${andWhere}
     ORDER BY "updatedAt" DESC`,
    qParams,
  );
  return rows.map((item) => ({
    id: String(item.id ?? ""),
    title: String(item.title ?? ""),
    project: String(item.project ?? ""),
    publicToken: String(item.publicToken ?? ""),
    sprint: String(item.sprint ?? ""),
  }));
}

export async function getTestSuitesByPlanIds(planIds: Array<string | number>) {
  const ids = planIds.map((id) => String(id)).filter(Boolean);
  if (ids.length === 0) return [];
  const { andWhere, params: qParams } = getAccessScope(await getCurrentUser());
  const rows = await selectAll(
    `SELECT id, "testPlanId", title, "publicToken"
     FROM "TestSuite"
     WHERE "deletedAt" IS NULL
     ${andWhere}
     AND "testPlanId" IN (${ids.map(() => "CAST(? AS TEXT)").join(", ")})
     ORDER BY "updatedAt" DESC`,
    [...qParams, ...ids],
  );
  return rows.map((row) => ({
    id: String(row.id ?? ""),
    testPlanId: String(row.testPlanId ?? ""),
    title: String(row.title ?? ""),
    token: String(row.publicToken ?? ""),
  }));
}

export async function getTestCaseStatsBySuiteIds(suiteIds: Array<string | number>) {
  const ids = suiteIds.map((id) => String(id)).filter(Boolean);
  if (ids.length === 0) return new Map<string, { passed: number; failed: number; total: number }>();
  const scope = getAccessScope(await getCurrentUser());
  const tcCompanyWhere = scope.getScopedAndClause("tc");
  const rows = await selectAll(
    `SELECT tc."testSuiteId" as suiteId,
      COUNT(*) as total,
      SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'passed' THEN 1 ELSE 0 END) as passed,
      SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'blocked' THEN 1 ELSE 0 END) as blocked
     FROM "TestCase" tc
     WHERE tc."deletedAt" IS NULL
     ${tcCompanyWhere}
     AND tc."testSuiteId" IN (${ids.map(() => "CAST(? AS TEXT)").join(", ")})
     GROUP BY tc."testSuiteId"`,
    scope.isAdmin ? ids : [...scope.params, ...ids],
  );
  const stats = new Map<string, { passed: number; failed: number; total: number }>();
  for (const row of rows) {
    const key = String(row.suiteId ?? "");
    if (!key) continue;
    stats.set(key, {
      passed: Number(row.passed ?? 0),
      failed: Number(row.failed ?? 0),
      total: Number(row.total ?? 0),
    });
  }
  return stats;
}
