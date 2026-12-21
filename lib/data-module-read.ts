import { db } from "@/lib/db";
import { codeFromId } from "@/lib/utils";
import { getCurrentUser } from "@/lib/auth";
import { type ModuleKey } from "@/lib/modules";
import { buildSearchClause, getAccessScope, normalizeTestCaseRow, normalizeTestPlanRow, normalizeTestSuiteRow } from "@/lib/data-helpers";
import { buildModuleFilterClause, type ModuleFilters } from "@/lib/module-filters";
import { generateDeploymentNotes } from "@/lib/deployment-notes";
import { normalizeRole, isWorkspaceAdmin } from "@/lib/roles";

async function selectAll(sqlStr: string, params: unknown[] = []): Promise<Array<Record<string, string | number | null>>> {
  return db.query<Record<string, string | number | null>>(sqlStr, params);
}

function hydrateDeploymentNotes<T extends Record<string, unknown>>(row: T) {
  if (!row) return row;
  return {
    ...row,
    notes: generateDeploymentNotes(String(row.changelog ?? "")),
  };
}

export async function getModuleRows(module: ModuleKey, limit?: number) {
  const currentUser = await getCurrentUser();
  const scope = getAccessScope(currentUser);
  const { isAdmin, where, andWhere, params: qParams } = scope;
  // ponytail: limit only wired for kanban-fed modules below; other callers (e.g. sortOrder reindex) need the full set, so default stays unbounded.
  const limitClause = limit ? ` LIMIT ${Math.max(1, Math.floor(limit))}` : "";

  switch (module) {
    case "test-plans":
      return (await selectAll(`SELECT "id", "uuid", "company", "publicToken", "title", "project", "sprint", "scope", "status", "startDate", "endDate", "notes", "assignee", "createdAt", "updatedAt", "deletedAt" FROM "TestPlan" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC`, qParams)).map((item) => {
        const normalized = normalizeTestPlanRow(item);
        return {
          ...normalized,
          code: codeFromId("PLAN", Number(item.id)),
          publicToken: normalized.publicToken || "",
        };
      });
    case "test-sessions":
      return await selectAll(`SELECT "id", "uuid", "company", "publicToken", "project", "date", "tester", "scope", "totalCases", "passed", "failed", "blocked", "result", "notes", "createdAt", "updatedAt", "deletedAt" FROM "TestSession" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC`, qParams);
    case "test-cases":
      return (await selectAll(`SELECT "id", "uuid", "company", "publicToken", "testSuiteId", "tcId", "typeCase", "preCondition", "caseName", "assignee", "testStep", "expectedResult", "actualResult", "status", "evidence", "priority", "sortOrder", "createdAt", "updatedAt", "deletedAt" FROM "TestCase" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC${limitClause}`, qParams)).map((item) => normalizeTestCaseRow(item));
    case "bugs":
      return await selectAll(`SELECT "id", "uuid", "company", "publicToken", "project", "module", "bugType", "title", "preconditions", "stepsToReproduce", "expectedResult", "actualResult", "severity", "priority", "status", "evidence", "relatedItems", "suggestedDev", "triageTier", "triageConfidence", "externalTicket", "sortOrder", "createdAt", "updatedAt", "deletedAt" FROM "Bug" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC${limitClause}`, qParams);
    case "tasks":
      return await selectAll(`SELECT "id", "uuid", "company", "publicToken", "title", "project", "relatedFeature", "category", "status", "priority", "durationMinutes", "startDate", "endDate", "description", "acceptanceCriteria", "assignee", "evidence", "sortOrder", "createdAt", "updatedAt", "deletedAt" FROM "Task" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC${limitClause}`, qParams);
    case "test-suites": {
      const suiteCompanyWhere = scope.getScopedAndClause("ts");
      const tcCompanyWhere = scope.getScopedAndClause("tc");
      return (await selectAll(
        `WITH case_stats AS (
          SELECT tc."testSuiteId" as suiteId,
            SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'passed' THEN 1 ELSE 0 END) as passed,
            SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'failed' THEN 1 ELSE 0 END) as failed,
            SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'blocked' THEN 1 ELSE 0 END) as blocked
          FROM "TestCase" tc
          WHERE tc."deletedAt" IS NULL${tcCompanyWhere}
          GROUP BY tc."testSuiteId"
        )
        SELECT ts.*, COALESCE(cs.passed, 0) as passed, COALESCE(cs.failed, 0) as failed, COALESCE(cs.blocked, 0) as blocked
         FROM "TestSuite" ts
          LEFT JOIN case_stats cs ON CAST(cs.suiteId AS INTEGER) = ts.id
         WHERE ts."deletedAt" IS NULL${suiteCompanyWhere} ORDER BY ts."createdAt" DESC, ts."id" DESC`,
        isAdmin ? [] : [...qParams, ...qParams]
      )).map((item) => ({
        ...normalizeTestSuiteRow(item),
        code: codeFromId("SUITE", Number(item.id)),
        passed: Number(item.passed ?? 0),
        failed: Number(item.failed ?? 0),
        blocked: Number(item.blocked ?? 0),
      }));
    }
    case "assignees": {
      const uWhere = andWhere.replace(/"workspaceId"/g, 'u."workspaceId"').replace(/"company"/g, 'u."company"');
      const assigneeRows = await selectAll(`SELECT u."id", u."name", u."role", u."email", COALESCE(a."skills", '') as "skills", 'active' as "status"
        FROM "User" u
        LEFT JOIN "Assignee" a ON a."userId" = u."id"
        WHERE u."deletedAt" IS NULL ${uWhere}
        ORDER BY u."createdAt" DESC, u."id" DESC`, qParams);
      return assigneeRows
        .filter((item: Record<string, string | number | null>) => normalizeRole(String(item.role ?? "")) !== "admin")
        .map((item: Record<string, string | number | null>) => ({
          ...item,
          id: String(item.id),
        }));
    }
    case "meeting-notes":
      return (await selectAll(`SELECT "id", "uuid", "company", "title", "date", "project", "relatedItems", "summary", "actionItems", "publicToken", "createdAt", "updatedAt", "deletedAt" FROM "MeetingNote" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC`, qParams)).map((item) => ({
        ...item,
        code: codeFromId("MEET", Number(item.id)),
      }));
    case "users":
      return await selectAll(`SELECT id, uuid, name, email, role, company, "createdAt" FROM "User" ${where} ORDER BY "createdAt" DESC, "id" DESC`, qParams);
    case "sprints": {
      const sprintWhere = scope.getScopedWhereClause("s");
      const tpCompanyFilter = scope.getScopedAndClause("tp2");
      const sprintRows = await selectAll(`
        SELECT s.*,
          (SELECT tp2."title" || '|||' || tp2."project" FROM "TestPlan" tp2
            WHERE (LOWER(TRIM(tp2."sprint")) = LOWER(TRIM(s."name"))
              OR LOWER(TRIM(s."name")) LIKE LOWER(TRIM(tp2."sprint")) || '%'
              OR LOWER(TRIM(tp2."sprint")) LIKE LOWER(TRIM(s."name")) || '%')
            ${tpCompanyFilter}
            AND tp2."deletedAt" IS NULL
            ORDER BY tp2."updatedAt" DESC LIMIT 1) AS "_planInfo"
        FROM "Sprint" s
        ${sprintWhere}
        ORDER BY s."createdAt" DESC, s."id" DESC${limitClause}
      `, isAdmin ? [] : [...qParams, ...qParams]);
      return sprintRows.map((row) => {
        const info = String(row._planInfo ?? "");
        const sep = info.indexOf("|||");
        const rest = { ...row };
        delete (rest as { _planInfo?: unknown })._planInfo;
        return {
          ...rest,
          testPlanTitle: sep >= 0 ? info.slice(0, sep) : (info || null),
          project: sep >= 0 ? info.slice(sep + 3) : null,
        };
      });
    }
    case "deployments":
      return (await selectAll(`SELECT "id", "uuid", "company", "publicToken", "project", "date", "version", "environment", "developer", "changelog", "status", "notes", "createdAt", "updatedAt", "deletedAt" FROM "Deployment" ${where} ORDER BY "createdAt" DESC, "id" DESC`, qParams)).map(hydrateDeploymentNotes);
    case "work-logs": {
      const isWsAdmin = isWorkspaceAdmin(currentUser?.role);
      // Admin sees all company data, regular user sees only their own
      const userFilter = isAdmin || isWsAdmin ? "" : ' AND "assignee" = ?';
      const userParams = isAdmin || isWsAdmin ? [] : [String(currentUser?.name ?? "").trim()];
      return await selectAll(`SELECT "id", "uuid", "company", "publicToken", "date", "startTime", "endTime", "durationMinutes", "category", "project", "description", "output", "notes", "assignee", "sicmundusEntryId", "sortOrder", "createdAt", "updatedAt", "deletedAt" FROM "WorkLog" WHERE "deletedAt" IS NULL ${andWhere}${userFilter} ORDER BY "date" DESC, CASE WHEN "startTime" IS NULL OR "startTime" = '' THEN 1 ELSE 0 END, "startTime" ASC, "createdAt" DESC, "id" DESC`, [...qParams, ...userParams]);
    }
    default:
      return [];
  }
}

/**
 * Lightweight projection for Kanban boards: omits heavy text/base64 `evidence` columns
 * so RSC payloads stay tiny (<20 KB) instead of shipping megabytes of base64 screenshots.
 * Rows include `_lightweight: true` so opening the detail modal fetches the full record on demand.
 */
export async function getModuleKanbanRows(module: ModuleKey, limit = 150) {
  const currentUser = await getCurrentUser();
  const { andWhere, params: qParams } = getAccessScope(currentUser);
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  const limitClause = ` LIMIT ${safeLimit}`;

  switch (module) {
    case "bugs": {
      const rows = await selectAll(
        `SELECT "id", "uuid", "company", "publicToken", "project", "module", "bugType", "title", "severity", "priority", "status", "suggestedDev", "triageTier", "triageConfidence", "externalTicket", "sortOrder", "createdAt", "updatedAt" FROM "Bug" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC${limitClause}`,
        qParams,
      );
      return rows.map((r) => ({ ...r, _lightweight: true }));
    }
    case "tasks": {
      const rows = await selectAll(
        `SELECT "id", "uuid", "company", "publicToken", "project", "relatedFeature", "title", "category", "status", "priority", "durationMinutes", "startDate", "endDate", "assignee", "sortOrder", "createdAt", "updatedAt" FROM "Task" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC${limitClause}`,
        qParams,
      );
      return rows.map((r) => ({ ...r, _lightweight: true }));
    }
    case "test-cases": {
      const rows = await selectAll(
        `SELECT "id", "uuid", "company", "publicToken", "testSuiteId", "tcId", "typeCase", "caseName", "assignee", "status", "priority", "sortOrder", "createdAt", "updatedAt" FROM "TestCase" WHERE "deletedAt" IS NULL ${andWhere} ORDER BY "createdAt" DESC, "id" DESC${limitClause}`,
        qParams,
      );
      return rows.map((r) => ({ ...normalizeTestCaseRow(r), _lightweight: true }));
    }
    default:
      return getModuleRows(module, safeLimit);
  }
}

// Allowed sort columns per module (whitelist to prevent SQL injection)
const SORTABLE_COLUMNS: Record<string, string[]> = {
  "test-plans": ["title", "project", "sprint", "status", "startDate", "endDate", "updatedAt", "createdAt"],
  "test-sessions": ["project", "date", "tester", "result", "totalCases", "updatedAt", "createdAt"],
  "test-cases": ["caseName", "typeCase", "assignee", "status", "priority", "updatedAt", "createdAt"],
  "bugs": ["title", "project", "module", "bugType", "severity", "priority", "status", "suggestedDev", "updatedAt", "createdAt"],
  "tasks": ["title", "project", "category", "status", "priority", "durationMinutes", "assignee", "updatedAt", "createdAt"],
  "test-suites": ["title", "status", "updatedAt", "createdAt"],
  "assignees": ["name", "role", "email", "updatedAt", "createdAt"],
  "meeting-notes": ["title", "date", "project", "updatedAt", "createdAt"],
  "users": ["name", "email", "role", "createdAt"],
  "sprints": ["name", "status", "startDate", "endDate"],
  "deployments": ["project", "date", "version", "status", "updatedAt", "createdAt"],
  "work-logs": ["date", "startTime", "endTime", "durationMinutes", "category", "project", "assignee", "updatedAt", "createdAt"],
};

const DEFAULT_ORDER: Record<string, string> = {
  "test-plans": '"createdAt" DESC, "id" DESC',
  "test-sessions": '"date" DESC, "createdAt" DESC, "id" DESC',
  "test-cases": '"createdAt" DESC, "id" DESC',
  "bugs": '"createdAt" DESC, "id" DESC',
  "tasks": '"createdAt" DESC, "id" DESC',
  "test-suites": '"createdAt" DESC, "id" DESC',
  "assignees": '"createdAt" DESC, "id" DESC',
  "meeting-notes": '"date" DESC, "createdAt" DESC, "id" DESC',
  "users": '"createdAt" DESC, "id" DESC',
  "sprints": '"createdAt" DESC, "id" DESC',
  "deployments": '"date" DESC, "createdAt" DESC, "id" DESC',
  "work-logs": '"date" DESC, CASE WHEN "startTime" IS NULL OR "startTime" = \'\' THEN 1 ELSE 0 END, "startTime" ASC, "createdAt" DESC, "id" DESC',
};

function buildOrderClause(module: string, sortBy?: string, sortDir?: "asc" | "desc"): string {
  if (!sortBy) return ` ORDER BY ${DEFAULT_ORDER[module] || '"updatedAt" DESC'}`;
  const allowed = SORTABLE_COLUMNS[module] || [];
  if (!allowed.includes(sortBy)) return ` ORDER BY ${DEFAULT_ORDER[module] || '"updatedAt" DESC'}`;
  const direction = sortDir === "asc" ? "ASC" : "DESC";
  if (module === "work-logs" && sortBy === "date") {
    return ` ORDER BY "date" ${direction}, CASE WHEN "startTime" IS NULL OR "startTime" = '' THEN 1 ELSE 0 END, "startTime" ASC, "createdAt" ASC`;
  }
  return ` ORDER BY "${sortBy}" ${direction}`;
}

export async function getModuleRowsPage(
  module: ModuleKey,
  page: number,
  pageSize: number,
  search?: string,
  sortBy?: string,
  sortDir?: "asc" | "desc",
  filters?: ModuleFilters,
) {
  const currentUser = await getCurrentUser();
  const scope = getAccessScope(currentUser);
  const { company, isAdmin, andWhere, params: qParams } = scope;
  const safePage = Math.max(1, Math.floor(page || 1));
  const safeSize = Math.max(1, Math.floor(pageSize || 10));
  const offset = (safePage - 1) * safeSize;
  const limitClause = ` LIMIT ${safeSize} OFFSET ${offset}`;
  const { clause: searchClause, params: searchParams } = buildSearchClause(module, search ?? "", company);
  const filterAlias = module === "test-suites" ? "ts" : module === "sprints" ? "s" : undefined;
  const { clause: filterClause, params: filterParams } = buildModuleFilterClause(module, filters, filterAlias);
  const combinedWhere = `${searchClause}${filterClause}`;
  const combinedFilterParams = [...searchParams, ...filterParams];

  // Build dynamic ORDER BY clause
  const orderClause = buildOrderClause(module, sortBy, sortDir);

  switch (module) {
    case "test-plans": {
      const [totalRow, rawRows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "TestPlan" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT "id", "uuid", "company", "publicToken", "title", "project", "sprint", "scope", "status", "startDate", "endDate", "notes", "assignee", "createdAt", "updatedAt", "deletedAt" FROM "TestPlan" WHERE "deletedAt" IS NULL ${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      const total = Number(totalRow?.total ?? 0);
      const rows = rawRows.map((item) => {
        const normalized = normalizeTestPlanRow(item);
        return {
          ...normalized,
          code: codeFromId("PLAN", Number(item.id)),
          publicToken: normalized.publicToken || "",
        };
      });
      return { rows, total };
    }
    case "test-sessions": {
      const [totalRow, rows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "TestSession" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT "id", "uuid", "company", "publicToken", "project", "date", "tester", "scope", "totalCases", "passed", "failed", "blocked", "result", "notes", "createdAt", "updatedAt", "deletedAt" FROM "TestSession" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "test-cases": {
      const [totalRow, rawRows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "TestCase" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT "id", "uuid", "company", "publicToken", "testSuiteId", "tcId", "typeCase", "preCondition", "caseName", "assignee", "testStep", "expectedResult", "actualResult", "status", "evidence", "priority", "sortOrder", "createdAt", "updatedAt", "deletedAt" FROM "TestCase" WHERE "deletedAt" IS NULL ${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      const rows = rawRows.map((item) => normalizeTestCaseRow(item));
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "bugs": {
      const [totalRow, rows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "Bug" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT "id", "uuid", "company", "publicToken", "project", "module", "bugType", "title", "preconditions", "stepsToReproduce", "expectedResult", "actualResult", "severity", "priority", "status", "evidence", "relatedItems", "suggestedDev", "triageTier", "triageConfidence", "externalTicket", "sortOrder", "createdAt", "updatedAt", "deletedAt" FROM "Bug" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "tasks": {
      const [totalRow, rows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "Task" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT "id", "uuid", "company", "publicToken", "title", "project", "relatedFeature", "category", "status", "priority", "durationMinutes", "startDate", "endDate", "description", "acceptanceCriteria", "assignee", "evidence", "sortOrder", "createdAt", "updatedAt", "deletedAt" FROM "Task" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "test-suites": {
      const suiteCompanyWhere = scope.getScopedAndClause("ts");
      const tcCompanyWhere = scope.getScopedAndClause("tc");
      const [totalRow, rawRows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "TestSuite" ts WHERE ts."deletedAt" IS NULL${suiteCompanyWhere}${combinedWhere}`, [...(isAdmin ? [] : qParams), ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(
          `WITH case_stats AS (
            SELECT tc."testSuiteId" as suiteId,
              SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'passed' THEN 1 ELSE 0 END) as passed,
              SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'failed' THEN 1 ELSE 0 END) as failed,
              SUM(CASE WHEN LOWER(COALESCE(tc."status", '')) = 'blocked' THEN 1 ELSE 0 END) as blocked
            FROM "TestCase" tc
            WHERE tc."deletedAt" IS NULL${tcCompanyWhere}
            GROUP BY tc."testSuiteId"
          )
          SELECT ts.*, COALESCE(cs.passed, 0) as passed, COALESCE(cs.failed, 0) as failed, COALESCE(cs.blocked, 0) as blocked
           FROM "TestSuite" ts
            LEFT JOIN case_stats cs ON CAST(cs.suiteId AS INTEGER) = ts.id
           WHERE ts."deletedAt" IS NULL${suiteCompanyWhere}${combinedWhere}${orderClause}${limitClause}`,
          isAdmin ? [...combinedFilterParams] : [...qParams, ...qParams, ...combinedFilterParams]
        ),
      ]);
      const rows = rawRows.map((item) => ({
        ...normalizeTestSuiteRow(item),
        code: codeFromId("SUITE", Number(item.id)),
        passed: Number(item.passed ?? 0),
        failed: Number(item.failed ?? 0),
        blocked: Number(item.blocked ?? 0),
      }));
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "assignees": {
      const [totalRow, rows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "User" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT id, name, role, email, '' as skills, 'active' as status, "createdAt", "updatedAt"
          FROM "User" WHERE "deletedAt" IS NULL ${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "meeting-notes": {
      const [totalRow, rawRows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "MeetingNote" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT "id", "uuid", "company", "title", "date", "project", "relatedItems", "summary", "actionItems", "publicToken", "createdAt", "updatedAt", "deletedAt" FROM "MeetingNote" WHERE "deletedAt" IS NULL ${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      const rows = rawRows.map((item) => ({
        ...item,
        code: codeFromId("MEET", Number(item.id)),
      }));
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "users": {
      const [totalRow, rows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "User" WHERE 1=1${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT id, uuid, name, email, role, company, "createdAt" FROM "User" WHERE 1=1${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "sprints": {
      const sprintWhere = scope.getScopedWhereClause("s");
      const sprintAndWhere = scope.getScopedAndClause("s");
      const tpCompanyFilter = scope.getScopedAndClause("tp2");
      const [totalRow, sprintRows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "Sprint" s WHERE s."deletedAt" IS NULL${sprintAndWhere}${combinedWhere}`, [...(isAdmin ? [] : qParams), ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`
          SELECT s.*,
            (SELECT tp2."title" || '|||' || tp2."project" FROM "TestPlan" tp2
              WHERE (LOWER(TRIM(tp2."sprint")) = LOWER(TRIM(s."name"))
                OR LOWER(TRIM(s."name")) LIKE LOWER(TRIM(tp2."sprint")) || '%'
                OR LOWER(TRIM(tp2."sprint")) LIKE LOWER(TRIM(s."name")) || '%')
              ${tpCompanyFilter}
              AND tp2."deletedAt" IS NULL
              ORDER BY tp2."updatedAt" DESC LIMIT 1) AS "_planInfo"
          FROM "Sprint" s
          ${sprintWhere}${isAdmin ? ' WHERE s."deletedAt" IS NULL' : ' AND s."deletedAt" IS NULL'}${combinedWhere}
          ${sortBy ? orderClause : ' ORDER BY s."createdAt" DESC, s."id" DESC'}${limitClause}
        `, [...(isAdmin ? [] : [...qParams, ...qParams]), ...combinedFilterParams]),
      ]);
      const rows = sprintRows.map((row) => {
        const info = String(row._planInfo ?? "");
        const sep = info.indexOf("|||");
        const rest = { ...row };
        delete (rest as { _planInfo?: unknown })._planInfo;
        return {
          ...rest,
          testPlanTitle: sep >= 0 ? info.slice(0, sep) : (info || null),
          project: sep >= 0 ? info.slice(sep + 3) : null,
        };
      });
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "deployments": {
      const [totalRow, rawRows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "Deployment" WHERE "deletedAt" IS NULL${andWhere}${combinedWhere}`, [...qParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT "id", "uuid", "company", "publicToken", "project", "date", "version", "environment", "developer", "changelog", "status", "notes", "createdAt", "updatedAt", "deletedAt" FROM "Deployment" WHERE "deletedAt" IS NULL ${andWhere}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...combinedFilterParams]),
      ]);
      const rows = rawRows.map(hydrateDeploymentNotes);
      return { rows, total: Number(totalRow?.total ?? 0) };
    }
    case "work-logs": {
      const isWsAdmin = isWorkspaceAdmin(currentUser?.role);
      // Admin sees all company data, regular user sees only their own
      const userFilter = isAdmin || isWsAdmin ? "" : ' AND "assignee" = ?';
      const userParams = isAdmin || isWsAdmin ? [] : [String(currentUser?.name ?? "").trim()];
      const [totalRow, rows] = await Promise.all([
        db.get(`SELECT COUNT(*) as total FROM "WorkLog" WHERE "deletedAt" IS NULL${andWhere}${userFilter}${combinedWhere}`, [...qParams, ...userParams, ...combinedFilterParams]) as Promise<{ total?: number } | undefined>,
        selectAll(`SELECT "id", "uuid", "company", "publicToken", "date", "startTime", "endTime", "durationMinutes", "category", "project", "description", "output", "notes", "assignee", "sicmundusEntryId", "sortOrder", "createdAt", "updatedAt", "deletedAt" FROM "WorkLog" WHERE "deletedAt" IS NULL ${andWhere}${userFilter}${combinedWhere}${orderClause}${limitClause}`, [...qParams, ...userParams, ...combinedFilterParams]),
      ]);
      const pageDates = Array.from(
        new Set(rows.map((r) => String(r.date ?? "").trim()).filter(Boolean)),
      );
      let totalsByDate = new Map<string, number>();
      if (pageDates.length > 0) {
        const placeholders = pageDates.map(() => "?").join(", ");
        const sumRows = await db.query<{ date?: string; total?: number | string }>(
          `SELECT "date", COALESCE(SUM(COALESCE("durationMinutes", 0)), 0) as total FROM "WorkLog" WHERE "deletedAt" IS NULL ${andWhere}${userFilter}${combinedWhere} AND "date" IN (${placeholders}) GROUP BY "date"`,
          [...qParams, ...userParams, ...combinedFilterParams, ...pageDates],
        );
        totalsByDate = new Map(
          sumRows.map((s) => [String(s.date ?? "").slice(0, 10), Number(s.total ?? 0) || 0]),
        );
      }
      const enrichedRows = rows.map((r) => {
        const dateKey = String(r.date ?? "").slice(0, 10);
        const serverTotal = totalsByDate.get(dateKey);
        return serverTotal && serverTotal > 0 ? { ...r, dailyTotalMinutes: serverTotal } : r;
      });
      return { rows: enrichedRows, total: Number(totalRow?.total ?? 0) };
    }
    default:
      return { rows: [], total: 0 };
  }
}

