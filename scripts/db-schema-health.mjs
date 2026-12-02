import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

const root = process.cwd();
// Read .env if it exists (local dev), fall back to process.env (CI/prod)
const env = { ...process.env };
const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) {
  const envText = fs.readFileSync(envFile, "utf8");
  Object.assign(env, Object.fromEntries(
    envText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const idx = line.indexOf("=");
        return [line.slice(0, idx).trim(), line.slice(idx + 1).trim().replace(/^"|"$/g, "")];
      }),
  ));
}

const schemaText = fs.readFileSync(path.join(root, "lib", "db", "db-schema-tables.ts"), "utf8");
const tableRegex = /name:\s*"([^"]+)"\s*,\s*schema:\s*`([\s\S]*?)`/g;
const expectedByTable = new Map();
let match;
while ((match = tableRegex.exec(schemaText)) !== null) {
  const table = match[1];
  const schema = match[2];
  const columns = schema
    .split("\n")
    .map((line) => line.trim().replace(/,$/, ""))
    .filter(Boolean)
    .map((def) => def.split(" ")[0]?.replace(/"/g, ""))
    .filter(Boolean)
    .filter((name) => name !== "PRIMARY" && name !== "FOREIGN" && name !== "UNIQUE" && name !== "CONSTRAINT");
  expectedByTable.set(table, columns);
}

const url = env.DATABASE_URL || env.POSTGRES_URL;
if (!url) {
  console.log(JSON.stringify({ ok: true, skipped: true, reason: "No DATABASE_URL - skipping DB health check" }));
  process.exit(0);
}
const client = new Client({ connectionString: url });
await client.connect();

const tableNames = [...expectedByTable.keys()];
const rows = await client.query(
  `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
  [tableNames],
);

const actualByTable = new Map();
for (const row of rows.rows) {
  if (!actualByTable.has(row.table_name)) actualByTable.set(row.table_name, new Set());
  actualByTable.get(row.table_name).add(row.column_name);
}

const softAllow = new Set(["sortOrder", "uuid"]);
const issues = [];
for (const [table, expected] of expectedByTable.entries()) {
  const actual = actualByTable.get(table) || new Set();
  const missingColumns = expected.filter((column) => !actual.has(column));
  const extraColumns = [...actual].filter((column) => !expected.includes(column) && !softAllow.has(column));
  if (missingColumns.length || extraColumns.length) {
    issues.push({ table, missingColumns, extraColumns });
  }
}

// Check workspaceId backfill completeness for all tables carrying company
const tablesWithCompany = [...expectedByTable.entries()]
  .filter(([, cols]) => cols.includes("company") && cols.includes("workspaceId"))
  .map(([name]) => name);

const backfillIssues = [];
for (const table of tablesWithCompany) {
  try {
    const { rows: stragglerRows } = await client.query(
      `SELECT COUNT(*) as count FROM "${table}" WHERE "workspaceId" IS NULL AND COALESCE("company", '') != ''`,
    );
    const unbackfilledCount = Number(stragglerRows[0]?.count ?? 0);
    if (unbackfilledCount > 0) {
      backfillIssues.push({ table, unbackfilledRows: unbackfilledCount });
    }
  } catch {
    // Ignore if table doesn't exist
  }
}

const result = {
  ok: issues.length === 0 && backfillIssues.length === 0,
  totalTables: tableNames.length,
  issues,
  backfillIssues,
};
console.log(JSON.stringify(result, null, 2));
await client.end();
process.exit(result.ok ? 0 : 1);
