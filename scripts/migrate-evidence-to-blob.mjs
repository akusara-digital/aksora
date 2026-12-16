#!/usr/bin/env node
/**
 * Manual one-time migration: moves inline `data:image/...;base64,...` strings
 * in `evidence` columns (Bug, TestCase, CaseVerdict, Task) to Vercel Blob URLs
 * to free Neon Free-tier storage and speed up queries.
 *
 * Usage:
 *   node scripts/migrate-evidence-to-blob.mjs           # dry-run (default, read-only)
 *   node scripts/migrate-evidence-to-blob.mjs --apply   # uploads to Vercel Blob and updates DB
 */
import crypto from "crypto";
import pg from "pg";
import { put } from "@vercel/blob";

const APPLY = process.argv.includes("--apply");
const TABLES = ["Bug", "TestCase", "CaseVerdict", "Task"];
const DATA_IMG_RE = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/;

async function uploadDataUrl(dataUrl, table, rowId, idx) {
  const match = dataUrl.match(DATA_IMG_RE);
  if (!match) return dataUrl;
  const mimeType = match[1].toLowerCase();
  const ext = mimeType.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "webp";
  const buffer = Buffer.from(match[2], "base64");
  const suffix = crypto.randomBytes(4).toString("hex");
  const key = `uploads/migrated/${table.toLowerCase()}-${rowId}-${idx}-${suffix}.${ext}`;
  const blob = await put(key, buffer, { access: "public", contentType: mimeType });
  return blob.url;
}

async function migrateTable(pool, table) {
  const { rows } = await pool.query(
    `SELECT "id", "evidence" FROM "${table}" WHERE "evidence" LIKE '%data:image/%'`,
  );
  let migratedRows = 0;
  let savedBytes = 0;

  for (const row of rows) {
    const raw = String(row.evidence || "").trim();
    if (!raw) continue;

    let updated = raw;
    if (raw.startsWith("[")) {
      try {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const next = [];
          for (let i = 0; i < list.length; i++) {
            const item = String(list[i] ?? "");
            if (DATA_IMG_RE.test(item)) {
              next.push(APPLY ? await uploadDataUrl(item, table, row.id, i) : "[blob-url]");
            } else {
              next.push(item);
            }
          }
          updated = JSON.stringify(next);
        }
      } catch {
        continue;
      }
    } else if (DATA_IMG_RE.test(raw)) {
      updated = APPLY ? await uploadDataUrl(raw, table, row.id, 0) : "[blob-url]";
    }

    if (updated !== raw) {
      savedBytes += Math.max(0, raw.length - updated.length);
      migratedRows += 1;
      if (APPLY) {
        await pool.query(`UPDATE "${table}" SET "evidence" = $1 WHERE "id" = $2`, [updated, row.id]);
      }
    }
  }

  return { found: rows.length, migratedRows, savedKB: Math.round(savedBytes / 1024) };
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is required.");
    process.exit(1);
  }
  if (APPLY && !process.env.BLOB_READ_WRITE_TOKEN) {
    console.error("BLOB_READ_WRITE_TOKEN is required when running with --apply.");
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  try {
    console.log(APPLY ? "[APPLY] Migrating inline base64 evidence to Vercel Blob..." : "[DRY-RUN] Scanning inline base64 evidence (no changes will be made)...");
    let totalSavedKB = 0;
    for (const table of TABLES) {
      const stats = await migrateTable(pool, table);
      totalSavedKB += stats.savedKB;
      console.log(`- ${table}: ${stats.migratedRows}/${stats.found} rows (${stats.savedKB} KB recoverable)`);
    }
    console.log(`Total recoverable DB storage: ${(totalSavedKB / 1024).toFixed(2)} MB`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
