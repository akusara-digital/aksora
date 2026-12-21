import { databaseUrl, schemaIndexSql, schemaTableSql, tables, expandSchemaType } from "@/lib/db-schema";
import { toPostgresQuery, type PostgresPool } from "@/lib/db-query-utils";

export type DbBootstrapDeps = {
  getPostgresPool: () => Promise<PostgresPool>;
  getSchemaInitPromise: () => Promise<void> | undefined;
  setSchemaInitPromise: (value: Promise<void> | undefined) => void;
};

async function execSchemaSql(queryStr: string, deps: DbBootstrapDeps) {
  const pool = await deps.getPostgresPool();
  const statements = queryStr.split(";").filter((s) => s.trim());
  await Promise.all(
    statements.map(async (s) => {
      try {
        await pool.query(toPostgresQuery(s));
      } catch (err: unknown) {
        if (
          typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err.code === "42P07" || err.code === "23505")
        ) {
          return;
        }
      }
    }),
  );
}

async function applyMissingColumns(deps: DbBootstrapDeps) {
  const columnQueries = tables.flatMap((table) =>
    table.schema
      .split("\n")
      .map((line) => line.trim().replace(/,$/, ""))
      .filter(Boolean)
      .map((def) => ({ table: table.name, def })),
  );

  const pool = await deps.getPostgresPool();
  const tableNames = [...new Set(tables.map((table) => table.name))];
  const placeholders = tableNames.map((_, i) => `$${i + 1}`).join(", ");
  let existingCols: Set<string>;
  try {
    const { rows } = await pool.query(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN (${placeholders})`,
      tableNames,
    );
    existingCols = new Set((rows as { table_name: string; column_name: string }[]).map((row) => `${row.table_name}.${row.column_name}`));
  } catch {
    existingCols = new Set();
  }

  for (const { table, def } of columnQueries) {
    if (def.startsWith("PRIMARY") || def.startsWith("FOREIGN") || def.startsWith("id ")) continue;
    const firstSpace = def.indexOf(" ");
    if (firstSpace <= 0) continue;
    const rawColumn = def.slice(0, firstSpace).trim();
    const rawType = def.slice(firstSpace + 1).trim().split(/\s+/)[0] || "TEXT";
    const columnName = rawColumn.replace(/"/g, "");
    if (existingCols.has(`${table}.${columnName}`)) continue;
    try {
      await pool.query(toPostgresQuery(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${columnName}" ${expandSchemaType(rawType)}`));
    } catch {
    }
  }
}

async function backfillPublicTokens(deps: DbBootstrapDeps) {
  const tablesToFill = [
    { table: "TestPlan", column: "publicToken" },
    { table: "TestSuite", column: "publicToken" },
    { table: "TestCase", column: "publicToken" },
    { table: "MeetingNote", column: "publicToken" },
    { table: "Task", column: "publicToken" },
    { table: "Bug", column: "publicToken" },
    { table: "TestSession", column: "publicToken" },
    { table: "Sprint", column: "publicToken" },
    { table: "Deployment", column: "publicToken" },
    { table: "WorkLog", column: "publicToken" },
    { table: "ModuleView", column: "publicToken" },
    { table: "Project", column: "publicToken" },
    { table: "ExploratorySession", column: "publicToken" },
  ];

  const pool = await deps.getPostgresPool();
  await Promise.all(
    tablesToFill.map(({ table, column }) =>
      pool.query(`UPDATE "${table}" SET "${column}" = md5(random()::text || id::text) WHERE COALESCE("${column}", '') = ''`),
    ),
  );
}

async function backfillSearchTokenEntityIdInt(deps: DbBootstrapDeps) {
  const pool = await deps.getPostgresPool();
  await pool.query(
    `UPDATE "SearchToken" SET "entityIdInt" = CAST("entityId" AS INTEGER) WHERE COALESCE("entityIdInt", 0) = 0`,
  );
}

async function backfillSortOrder(deps: DbBootstrapDeps) {
  const tablesToFill = ["Task", "Bug", "TestCase", "Sprint", "TestPlan", "TestSession", "TestSuite", "MeetingNote", "Deployment", "Assignee", "User"];

  const pool = await deps.getPostgresPool();
  const existing = await Promise.all(
    tablesToFill.map(async (table) => {
      const { rows } = await pool.query(
        `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'sortOrder' LIMIT 1`,
        [table],
      );
      if (rows.length === 0) return null;
      const { rows: needRows } = await pool.query(`SELECT 1 FROM "${table}" WHERE "sortOrder" = 0 LIMIT 1`);
      return needRows.length > 0 ? table : null;
    }),
  );
  await Promise.all(
    existing.filter(Boolean).map((table) =>
      pool.query(`WITH ranked AS (
        SELECT id, (SELECT COALESCE(MAX("sortOrder"), 0) FROM "${table}") + ROW_NUMBER() OVER (ORDER BY COALESCE("updatedAt", "createdAt") ASC, id ASC) AS rn
        FROM "${table}"
        WHERE "sortOrder" = 0
      ) UPDATE "${table}" t SET "sortOrder" = ranked.rn FROM ranked WHERE t.id = ranked.id`),
    ),
  );
}

async function ensureKanbanSortOrderColumns(deps: DbBootstrapDeps) {
  const tablesToFix = ["Task", "Bug", "TestCase", "Sprint", "TestPlan", "TestSession", "TestSuite", "MeetingNote", "Deployment", "Assignee", "User"];

  const pool = await deps.getPostgresPool();
  for (const table of tablesToFix) {
    try {
      const { rows } = await pool.query(
        `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'sortOrder' LIMIT 1`,
        [table],
      );
      if (rows.length > 0) continue;
      await pool.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0`);
    } catch {
    }
  }
}

const globalBootstrap = globalThis as unknown as { __schemaBootstrapDone?: boolean; __schemaVersion?: number };

const CURRENT_MIGRATION_VERSION = 16;

async function backfillUuids(deps: DbBootstrapDeps) {
  const pool = await deps.getPostgresPool();
  try {
    await pool.query(`ALTER TABLE "User" ALTER COLUMN "uuid" SET DEFAULT gen_random_uuid()::text`);
  } catch { /* non-critical */ }
  try {
    await pool.query(`ALTER TABLE "Workspace" ALTER COLUMN "uuid" SET DEFAULT gen_random_uuid()::text`);
  } catch { /* non-critical */ }

  try {
    await pool.query(`UPDATE "User" SET "uuid" = gen_random_uuid()::text WHERE "uuid" IS NULL OR "uuid" = ''`);
  } catch { /* non-critical */ }
  try {
    await pool.query(`UPDATE "Workspace" SET "uuid" = gen_random_uuid()::text WHERE "uuid" IS NULL OR "uuid" = ''`);
  } catch { /* non-critical */ }

  const tables = [
    "User", "Workspace", "Project", "Sprint", "Task", "Bug", "TestCase",
    "TestPlan", "TestSession", "TestSuite", "ActivityLog", "MeetingNote",
    "Deployment", "WorkLog", "Note", "VaultEntry", "ExploratorySession",
    "ExecutionRun", "Assignee", "ProjectMember", "Invite"
  ];
  for (const table of tables) {
    try {
      await pool.query(`UPDATE "${table}" SET "uuid" = gen_random_uuid()::text WHERE "uuid" IS NULL OR "uuid" = ''`);
    } catch { /* non-critical */ }
  }
}

async function getMigrationVersion(deps: DbBootstrapDeps): Promise<number> {
  try {
    const pool = await deps.getPostgresPool();
    const { rows } = await pool.query('SELECT "version" FROM "_migrations" ORDER BY "version" DESC LIMIT 1');
    return (rows[0] as { version: number })?.version ?? 0;
  } catch {
    return 0;
  }
}

async function setMigrationVersion(deps: DbBootstrapDeps, version: number): Promise<void> {
  const createSql = `CREATE TABLE IF NOT EXISTS "_migrations" ("version" INTEGER NOT NULL, "appliedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
  const insertSql = `INSERT INTO "_migrations" ("version") VALUES ($1)`;
  const pool = await deps.getPostgresPool();
  await pool.query(createSql);
  await pool.query(insertSql, [version]);
}

async function backfillProjectsFromExistingData(deps: DbBootstrapDeps) {
  const pool = await deps.getPostgresPool();
  try {
    const sourceTables = ["TestPlan", "Task", "Bug", "TestSession", "Deployment", "MeetingNote"];
    for (const table of sourceTables) {
      try {
        const { rows } = await pool.query(
          `SELECT DISTINCT "project", "company", "workspaceId"
           FROM "${table}"
           WHERE "deletedAt" IS NULL AND COALESCE("project", '') != '' AND "project" != '-' AND "project" != 'undefined' AND "project" != 'null'`,
        );
        for (const r of rows as Array<{ project: string; company: string; workspaceId: number | null }>) {
          const name = String(r.project || "").trim();
          if (!name) continue;
          const company = String(r.company || "").trim();
          const workspaceId = r.workspaceId ? Number(r.workspaceId) : null;

          const words = name.replace(/[^a-zA-Z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
          let key = "";
          if (words.length >= 2) {
            key = words.map((w) => w[0]).join("").slice(0, 4).toUpperCase();
          } else if (words.length === 1) {
            key = words[0].slice(0, 4).toUpperCase();
          }
          if (key.length < 2) key = "PRJ";

          const existing = await pool.query(
            workspaceId
              ? `SELECT "id" FROM "Project" WHERE LOWER("name") = LOWER($1) AND "workspaceId" = $2 AND "deletedAt" IS NULL LIMIT 1`
              : `SELECT "id" FROM "Project" WHERE LOWER("name") = LOWER($1) AND "company" = $2 AND "deletedAt" IS NULL LIMIT 1`,
            workspaceId ? [name, workspaceId] : [name, company],
          );
          if (existing.rows.length === 0) {
            await pool.query(
              `INSERT INTO "Project" ("name", "key", "company", "workspaceId", "status", "publicToken")
               VALUES ($1, $2, $3, $4, 'active', md5(random()::text || clock_timestamp()::text))`,
              [name, key, company, workspaceId],
            );
          }
        }
      } catch {
        // Source table might not exist yet
      }
    }

    // Ensure entities with missing/empty project are backfilled to a default "General" project
    for (const table of sourceTables) {
      try {
        const { rows: emptyRows } = await pool.query(
          `SELECT DISTINCT "company", "workspaceId"
           FROM "${table}"
           WHERE COALESCE("project", '') = '' OR "project" = '-' OR "project" = 'undefined' OR "project" = 'null'`,
        );
        for (const er of emptyRows as Array<{ company: string; workspaceId: number | null }>) {
          const company = String(er.company || "").trim();
          const workspaceId = er.workspaceId ? Number(er.workspaceId) : null;
          if (!company) continue;

          const existingGen = await pool.query(
            `SELECT "id" FROM "Project" WHERE "name" = 'General' AND "company" = $1 AND "deletedAt" IS NULL LIMIT 1`,
            [company],
          );
          if (existingGen.rows.length === 0) {
            await pool.query(
              `INSERT INTO "Project" ("name", "key", "company", "workspaceId", "description", "status", "publicToken")
               VALUES ('General', 'GEN', $1, $2, 'Default workspace project for unassigned items.', 'active', md5(random()::text || clock_timestamp()::text))`,
              [company, workspaceId],
            );
          }

          await pool.query(
            `UPDATE "${table}"
             SET "project" = 'General'
             WHERE (COALESCE("project", '') = '' OR "project" = '-' OR "project" = 'undefined' OR "project" = 'null')
               AND "company" = $1`,
            [company],
          );
        }
      } catch {
        // Source table might not exist yet
      }
    }
  } catch (err) {
    console.warn("backfillProjectsFromExistingData error (non-fatal):", err);
  }
}

async function backfillWorkspaceIds(deps: DbBootstrapDeps) {
  const pool = await deps.getPostgresPool();
  const tablesToBackfill = [
    "Project", "Task", "Bug", "TestCase", "TestPlan", "TestSession", "TestSuite", "Sprint",
    "MeetingNote", "Assignee", "User", "Deployment", "ExecutionRun", "CaseVerdict",
    "DashboardComment", "PresenceHeartbeat", "DashboardFilter", "WorkLog", "ModuleView",
    "NotificationPreference", "CollaborationPresence", "ActivityLog", "SearchToken", "ApiKey",
  ];

  // 1. Collect distinct non-empty company values across all tables and ensure Workspace rows exist
  for (const table of tablesToBackfill) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = await pool.query(
        `SELECT DISTINCT "company" FROM "${table}" WHERE COALESCE("company", '') != ''`,
      );
      const rows = res?.rows || [];
      for (const row of rows) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const name = String((row as any)?.company || "").trim();
        if (!name) continue;
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "workspace";
        try {
          await pool.query(
            `INSERT INTO "Workspace" ("name", "slug") VALUES ($1, $2) ON CONFLICT ("name") DO NOTHING`,
            [name, slug],
          );
        } catch {
          const altSlug = `${slug}-${Math.floor(1000 + Math.random() * 9000)}`;
          await pool.query(
            `INSERT INTO "Workspace" ("name", "slug") VALUES ($1, $2) ON CONFLICT ("name") DO NOTHING`,
            [name, altSlug],
          ).catch(() => {});
        }
      }
    } catch {
      // Table might not exist yet
    }
  }

  // 2. Set workspaceId on each table by matching company name to Workspace.name
  for (const table of tablesToBackfill) {
    try {
      await pool.query(`
        UPDATE "${table}" t
        SET "workspaceId" = w."id"
        FROM "Workspace" w
        WHERE w."name" = t."company"
          AND t."workspaceId" IS NULL
          AND COALESCE(t."company", '') != ''
      `);
    } catch {
      // Ignore if table/column not ready
    }
  }

  // 3. Ensure WorkspaceMembership rows exist for all User rows with a workspaceId
  try {
    await pool.query(`
      INSERT INTO "WorkspaceMembership" ("workspaceId", "userId", "role", "status")
      SELECT u."workspaceId", u."id", COALESCE(NULLIF(u."role", ''), 'qa'), 'active'
      FROM "User" u
      WHERE u."workspaceId" IS NOT NULL
      ON CONFLICT ("workspaceId", "userId") DO NOTHING
    `);
  } catch {
    // Ignore if constraint or columns not ready
  }
}

async function pruneOrphanWorkspaceMemberships(deps: DbBootstrapDeps) {
  const pool = await deps.getPostgresPool();
  // Remove WorkspaceMembership rows with no matching Workspace or User
  try {
    await pool.query(`
      DELETE FROM "WorkspaceMembership"
      WHERE "workspaceId" NOT IN (SELECT "id" FROM "Workspace")
         OR "userId" NOT IN (SELECT "id" FROM "User")
    `);
  } catch {
    // Ignore if tables not ready
  }
}

async function migrateTaskDueDateToStartEnd(deps: DbBootstrapDeps) {
  const pool = await deps.getPostgresPool();
  // Add startDate/endDate columns if they don't exist
  try {
    await pool.query(`ALTER TABLE "Task" ADD COLUMN IF NOT EXISTS "startDate" TEXT`);
    await pool.query(`ALTER TABLE "Task" ADD COLUMN IF NOT EXISTS "endDate" TEXT`);
  } catch { /* columns may already exist */ }
  // Copy dueDate data to startDate/endDate where they are empty
  try {
    await pool.query(`UPDATE "Task" SET "startDate" = "dueDate" WHERE COALESCE("startDate", '') = '' AND COALESCE("dueDate", '') != ''`);
    await pool.query(`UPDATE "Task" SET "endDate" = "dueDate" WHERE COALESCE("endDate", '') = '' AND COALESCE("dueDate", '') != ''`);
  } catch { /* ignore if dueDate column doesn't exist */ }
  try {
    await pool.query(`ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "durationMinutes" INTEGER DEFAULT 0`);
  } catch { /* column may already exist */ }
}

export async function ensureSchemaBootstrap(deps: DbBootstrapDeps) {
  if (typeof window !== "undefined") return;
  if (globalBootstrap.__schemaVersion !== CURRENT_MIGRATION_VERSION) {
    globalBootstrap.__schemaBootstrapDone = false;
    deps.setSchemaInitPromise(undefined);
    globalBootstrap.__schemaVersion = CURRENT_MIGRATION_VERSION;
  }
  if (!deps.getSchemaInitPromise()) {
    deps.setSchemaInitPromise((async () => {
      try {
        // Fast-path: check migration version first. If DB is already at the latest version,
        // bypass 68+ redundant CREATE TABLE and ALTER TABLE queries entirely.
        const currentVersion = await getMigrationVersion(deps);
        if (currentVersion >= CURRENT_MIGRATION_VERSION) {
          globalBootstrap.__schemaBootstrapDone = true;
          return;
        }

        await execSchemaSql(schemaTableSql, deps);
        await applyMissingColumns(deps);
        await ensureKanbanSortOrderColumns(deps);

        if (!globalBootstrap.__schemaBootstrapDone) {
          if (currentVersion < CURRENT_MIGRATION_VERSION) {
            await backfillSearchTokenEntityIdInt(deps);
            await execSchemaSql(schemaIndexSql, deps);
            await backfillPublicTokens(deps);
            await backfillSortOrder(deps);
            await migrateTaskDueDateToStartEnd(deps);
            await backfillWorkspaceIds(deps);
            await pruneOrphanWorkspaceMemberships(deps);
            await backfillProjectsFromExistingData(deps);
            await backfillUuids(deps);
            await setMigrationVersion(deps, CURRENT_MIGRATION_VERSION);
          }
          globalBootstrap.__schemaBootstrapDone = true;
        }
      } catch (err) {
        deps.setSchemaInitPromise(undefined);
        if (databaseUrl) {
          console.error("Schema init error:", err);
        }
      }
    })());
  }
  return deps.getSchemaInitPromise();
}
