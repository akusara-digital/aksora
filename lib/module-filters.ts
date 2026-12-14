import type { ModuleKey } from "@/lib/modules";

export const MODULE_FILTER_KEYS = [
  "project",
  "testPlanLabel",
  "status",
  "result",
  "severity",
  "priority",
  "environment",
  "assignee",
  "category",
  "sprint",
  "role",
  "datePreset",
] as const;

export type ModuleFilterKey = (typeof MODULE_FILTER_KEYS)[number];
export type ModuleFilters = Partial<Record<ModuleFilterKey, string>>;

const MODULE_FILTER_KEY_SET = new Set<string>(MODULE_FILTER_KEYS);

export function isModuleFilterKey(key: string): key is ModuleFilterKey {
  return MODULE_FILTER_KEY_SET.has(key);
}

export function extractModuleFiltersFromSearchParams(
  query: Record<string, string | string[] | undefined>,
): ModuleFilters {
  const action = Array.isArray(query.action) ? query.action[0] : query.action;
  if (action === "new") return {};

  const filters: ModuleFilters = {};
  for (const key of MODULE_FILTER_KEYS) {
    const raw = query[key];
    const value = String(Array.isArray(raw) ? raw[0] : raw ?? "").trim();
    if (value) {
      filters[key] = value;
    }
  }
  return filters;
}

const ASSIGNEE_COLUMN_BY_MODULE: Partial<Record<ModuleKey, string>> = {
  bugs: "suggestedDev",
  deployments: "developer",
  "test-sessions": "tester",
  tasks: "assignee",
  "work-logs": "assignee",
  "test-plans": "assignee",
  "test-suites": "assignee",
  "test-cases": "assignee",
};

const DIRECT_COLUMN_MODULES: Record<string, ReadonlySet<ModuleKey>> = {
  project: new Set<ModuleKey>([
    "test-plans",
    "test-sessions",
    "bugs",
    "tasks",
    "meeting-notes",
    "deployments",
    "work-logs",
  ]),
  status: new Set<ModuleKey>([
    "test-plans",
    "test-cases",
    "bugs",
    "tasks",
    "test-suites",
    "sprints",
    "deployments",
  ]),
  result: new Set<ModuleKey>(["test-sessions"]),
  severity: new Set<ModuleKey>(["bugs"]),
  priority: new Set<ModuleKey>(["test-cases", "bugs", "tasks"]),
  environment: new Set<ModuleKey>(["deployments"]),
  category: new Set<ModuleKey>(["work-logs", "tasks"]),
  sprint: new Set<ModuleKey>(["test-plans"]),
  role: new Set<ModuleKey>(["users", "assignees"]),
};

const DATE_COLUMN_BY_MODULE: Partial<Record<ModuleKey, "startDate" | "date">> = {
  tasks: "startDate",
  "test-plans": "startDate",
  sprints: "startDate",
  "work-logs": "date",
  deployments: "date",
  "meeting-notes": "date",
  "test-sessions": "date",
};

function quoteCol(column: string, alias?: string): string {
  return alias ? `${alias}."${column}"` : `"${column}"`;
}

function buildDatePresetCondition(
  module: ModuleKey,
  preset: string,
  alias?: string,
  now: Date = new Date(),
): { condition: string; params: string[] } | null {
  const primaryDateCol = DATE_COLUMN_BY_MODULE[module];
  const createdCol = quoteCol("createdAt", alias);
  const dateExpr = primaryDateCol
    ? `SUBSTRING(COALESCE(NULLIF(TRIM(CAST(${quoteCol(primaryDateCol, alias)} AS TEXT)), ''), CAST(${createdCol} AS TEXT)), 1, 10)`
    : `SUBSTRING(CAST(${createdCol} AS TEXT), 1, 10)`;

  const todayStr = now.toISOString().slice(0, 10);

  if (preset === "today") {
    return { condition: `${dateExpr} = ?`, params: [todayStr] };
  }
  if (preset === "yesterday") {
    const yesterday = new Date(now);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    return { condition: `${dateExpr} = ?`, params: [yesterday.toISOString().slice(0, 10)] };
  }
  if (preset === "this-week") {
    const day = (now.getUTCDay() + 6) % 7;
    const monday = new Date(now);
    monday.setUTCDate(monday.getUTCDate() - day);
    const sunday = new Date(monday);
    sunday.setUTCDate(sunday.getUTCDate() + 6);
    return {
      condition: `${dateExpr} >= ? AND ${dateExpr} <= ?`,
      params: [monday.toISOString().slice(0, 10), sunday.toISOString().slice(0, 10)],
    };
  }
  if (preset === "this-month") {
    return {
      condition: `SUBSTRING(${dateExpr}, 1, 7) = ?`,
      params: [todayStr.slice(0, 7)],
    };
  }
  if (preset === "last-30") {
    const past30 = new Date(now);
    past30.setUTCDate(past30.getUTCDate() - 30);
    return {
      condition: `${dateExpr} >= ? AND ${dateExpr} <= ?`,
      params: [past30.toISOString().slice(0, 10), todayStr],
    };
  }
  return null;
}

export function buildModuleFilterClause(
  module: ModuleKey,
  filters?: ModuleFilters,
  alias?: string,
  now?: Date,
): { clause: string; params: string[] } {
  if (!filters) return { clause: "", params: [] };

  const conditions: string[] = [];
  const params: string[] = [];

  for (const key of MODULE_FILTER_KEYS) {
    const value = String(filters[key] ?? "").trim();
    if (!value) continue;

    if (key === "datePreset") {
      const dateFilter = buildDatePresetCondition(module, value, alias, now);
      if (dateFilter) {
        conditions.push(dateFilter.condition);
        params.push(...dateFilter.params);
      }
      continue;
    }

    if (key === "assignee") {
      const assigneeCol = ASSIGNEE_COLUMN_BY_MODULE[module];
      if (assigneeCol) {
        conditions.push(`LOWER(TRIM(COALESCE(${quoteCol(assigneeCol, alias)}, ''))) = LOWER(?)`);
        params.push(value);
      }
      continue;
    }

    if (module === "test-suites" && key === "testPlanLabel") {
      const suitePlanCol = quoteCol("testPlanId", alias);
      conditions.push(
        `EXISTS (SELECT 1 FROM "TestPlan" tp_filter WHERE CAST(tp_filter."id" AS TEXT) = CAST(${suitePlanCol} AS TEXT) AND tp_filter."deletedAt" IS NULL AND LOWER(TRIM(COALESCE(tp_filter."title", ''))) = LOWER(?))`,
      );
      params.push(value);
      continue;
    }

    if (module === "test-suites" && key === "project") {
      const suitePlanCol = quoteCol("testPlanId", alias);
      conditions.push(
        `EXISTS (SELECT 1 FROM "TestPlan" tp_proj WHERE CAST(tp_proj."id" AS TEXT) = CAST(${suitePlanCol} AS TEXT) AND tp_proj."deletedAt" IS NULL AND LOWER(TRIM(COALESCE(tp_proj."project", ''))) = LOWER(?))`,
      );
      params.push(value);
      continue;
    }

    const allowedModules = DIRECT_COLUMN_MODULES[key];
    if (allowedModules && allowedModules.has(module)) {
      conditions.push(`LOWER(TRIM(COALESCE(${quoteCol(key, alias)}, ''))) = LOWER(?)`);
      params.push(value);
    }
  }

  if (conditions.length === 0) {
    return { clause: "", params: [] };
  }

  return {
    clause: ` AND ${conditions.join(" AND ")}`,
    params,
  };
}
