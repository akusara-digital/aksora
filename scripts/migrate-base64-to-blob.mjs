import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { put } from "@vercel/blob";
import { Pool } from "@neondatabase/serverless";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const p = path.resolve(process.cwd(), file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq < 0) continue;
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
      if (!process.env[k] && v) process.env[k] = v;
    }
  }
}

function parseDataUrl(raw) {
  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(raw.trim());
  if (!match) return null;
  const mimeType = match[1];
  const ext = mimeType.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "webp";
  return { mimeType, ext, buffer: Buffer.from(match[2], "base64") };
}

async function uploadDataUrl(raw) {
  const parsed = parseDataUrl(raw);
  if (!parsed) return raw;
  const name = `uploads/migrated-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${parsed.ext}`;
  const blob = await put(name, parsed.buffer, {
    access: "public",
    contentType: parsed.mimeType,
  });
  return blob.url;
}

async function main() {
  loadEnv();
  const apply = process.argv.includes("--apply");
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

  if (!dbUrl) {
    console.error("Missing DATABASE_URL / POSTGRES_URL");
    process.exit(1);
  }
  if (apply && !blobToken) {
    console.error("Missing BLOB_READ_WRITE_TOKEN (required with --apply)");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: dbUrl });
  const tables = ["Task", "Bug", "TestCase", "TestSession", "CaseVerdict", "CaseVerdictAttempt"];
  let totalRows = 0;
  let migratedRows = 0;

  try {
    for (const table of tables) {
      const { rows } = await pool.query(
        `SELECT "id", "evidence" FROM "${table}" WHERE "evidence" LIKE '%data:image/%'`,
      );
      totalRows += rows.length;
      console.log(`[${table}] Found ${rows.length} row(s) with base64 evidence`);
      if (!apply || rows.length === 0) continue;

      for (const row of rows) {
        const raw = String(row.evidence || "").trim();
        let nextVal = raw;
        if (raw.startsWith("[")) {
          try {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
              const updated = await Promise.all(
                arr.map((item) => (typeof item === "string" && item.startsWith("data:image/") ? uploadDataUrl(item) : item)),
              );
              nextVal = JSON.stringify(updated);
            }
          } catch {
            continue;
          }
        } else if (raw.startsWith("data:image/")) {
          nextVal = await uploadDataUrl(raw);
        }

        if (nextVal !== raw) {
          await pool.query(`UPDATE "${table}" SET "evidence" = $1 WHERE "id" = $2`, [nextVal, row.id]);
          migratedRows += 1;
        }
      }
    }
    console.log(apply ? `Done. Migrated ${migratedRows}/${totalRows} row(s).` : `Dry run complete. ${totalRows} row(s) eligible. Pass --apply to migrate.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
