import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope, makePublicToken } from "@/lib/data-helpers";
import { db } from "@/lib/db";
import {
  loginSicmundus,
  getSicmundusEntries,
  getSicmundusTasks,
  autoSyncWorkLogToSicmundus,
} from "@/lib/sicmundus";
import { normalizeTimeString } from "@/lib/utils";

export const dynamic = "force-dynamic";

function normalizeSyncedProjectName(rawProject: string, taskTitle: string): string {
  const projLow = rawProject.trim().toLowerCase();
  const titleLow = taskTitle.trim().toLowerCase();
  if (projLow === "vanapp testing" || projLow === "vanapp" || projLow === "vanapp revamp" || titleLow.includes("vanapp")) {
    return "VANAPP";
  }
  if (projLow === "auracheck" || titleLow.includes("auracheck")) {
    return "AURACHECK";
  }
  if (projLow === "cimb cdp" || titleLow.includes("cimb cdp")) {
    return "CIMB CDP";
  }
  if (projLow === "cimb dpd" || projLow === "cdp insider" || titleLow.includes("dpd")) {
    return "CIMB DPD";
  }
  if (
    projLow === "website asset" ||
    projLow === "website maintenance" ||
    projLow === "indonesia travel asset" ||
    projLow === "indonesia travel asset (website maintenance)" ||
    titleLow.includes("indonesia travel") ||
    titleLow.includes("mot - asset")
  ) {
    return "INDONESIA TRAVEL ASSET";
  }
  return rawProject.trim() || "Sicmundus";
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    username?: string;
    password?: string;
  };
  const customUser = body.username ? String(body.username).trim() : undefined;
  const customPass = body.password ? String(body.password) : undefined;

  const { company, workspaceId } = getAccessScope(user);
  const targetWorkspaceId = workspaceId || 1;
  const targetCompany = company || "Akusara Project";

  try {
    const auth = await loginSicmundus(customUser, customPass);
    const assigneeName = String(auth.user?.full_name || auth.user?.username || user.name || "Alexander Wright").trim();
    const [tasks, entries] = await Promise.all([
      getSicmundusTasks(auth.token, auth.user?.id),
      getSicmundusEntries(auth.token),
    ]);

    const taskMap = new Map<string, { title: string; project_name: string; category?: string }>();
    for (const t of tasks) {
      taskMap.set(t.id, {
        title: t.title || "Daily Task",
        project_name: t.project_name || t.title || "Sicmundus",
        category: t.category || "Testing",
      });
    }

    const workspaceProjects = await db.query<{ id: number; name: string }>(
      'SELECT "id", "name" FROM "Project" WHERE "deletedAt" IS NULL AND "workspaceId" = CAST(? AS INTEGER)',
      [targetWorkspaceId]
    );
    const projectIdByLowerName = new Map<string, number>();
    for (const p of workspaceProjects) {
      if (p.name) projectIdByLowerName.set(p.name.trim().toLowerCase(), p.id);
    }

    const existingRows = await db.query<{ id: number; sicmundusEntryId: string; durationMinutes: number }>(
      'SELECT "id", "sicmundusEntryId", "durationMinutes" FROM "WorkLog" WHERE "deletedAt" IS NULL AND "sicmundusEntryId" IS NOT NULL AND "company" = ? AND "workspaceId" = CAST(? AS INTEGER)',
      [targetCompany, targetWorkspaceId]
    );
    const existingMap = new Map<string, { id: number; durationMinutes: number }>();
    for (const row of existingRows) {
      if (row.sicmundusEntryId) {
        existingMap.set(row.sicmundusEntryId, row);
      }
    }

    const liveEntryIds = new Set<string>();
    for (const entry of entries) {
      if (entry.id) liveEntryIds.add(entry.id);
    }

    let newlyImported = 0;
    let updatedCount = 0;
    let prunedCount = 0;

    for (const entry of entries) {
      const entryId = entry.id;
      if (!entryId) continue;

      const dur = Math.max(1, entry.duration_minutes || 60);
      const existing = existingMap.get(entryId);

      if (existing) {
        if (existing.durationMinutes !== dur) {
          await db.run(
            'UPDATE "WorkLog" SET "durationMinutes" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER) AND "company" = ? AND "workspaceId" = CAST(? AS INTEGER)',
            [dur, existing.id, targetCompany, targetWorkspaceId]
          );
          updatedCount++;
        }
        continue;
      }

      // New entry from Sicmundus -> insert into Aksora
      const parentTask = taskMap.get(entry.task_id);
      const dateStr = entry.start_time ? entry.start_time.slice(0, 10) : new Date().toISOString().slice(0, 10);
      const desc = parentTask?.title || "Daily QA & Engineering Work";
      const rawProj = parentTask?.project_name || parentTask?.title || "Sicmundus";
      const proj = normalizeSyncedProjectName(rawProj, desc);
      const matchedProjectId = projectIdByLowerName.get(proj.toLowerCase()) ?? null;
      const cat = parentTask?.category || "Testing";
      const notes = entry.notes || "";
      const publicToken = makePublicToken();

      await db.run(
        `INSERT INTO "WorkLog" (
          "company", "workspaceId", "publicToken", "date",
          "startTime", "endTime", "durationMinutes",
          "category", "project", "projectId", "description", "output", "notes",
          "assignee", "sicmundusTaskId", "sicmundusSubtaskId", "sicmundusEntryId"
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          targetCompany,
          targetWorkspaceId,
          publicToken,
          dateStr,
          entry.start_time ? normalizeTimeString(entry.start_time) : "02:00",
          entry.end_time ? normalizeTimeString(entry.end_time) : "10:00",
          dur,
          cat,
          proj,
          matchedProjectId,
          desc,
          notes,
          notes,
          assigneeName,
          entry.task_id || null,
          entry.subtask_id || null,
          entryId,
        ]
      );
      newlyImported++;
    }

    // Auto-prune synced Aksora entries that no longer exist in Sicmundus.
    // Guarded by liveEntryIds.size > 0 so a transient empty API response never wipes local logs.
    if (liveEntryIds.size > 0) {
      for (const row of existingRows) {
        if (row.sicmundusEntryId && !liveEntryIds.has(row.sicmundusEntryId)) {
          await db.run(
            'UPDATE "WorkLog" SET "deletedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER) AND "company" = ? AND "workspaceId" = CAST(? AS INTEGER)',
            [row.id, targetCompany, targetWorkspaceId]
          );
          prunedCount++;
        }
      }
    }

    // Push local unsynced Aksora WorkLogs -> Sicmundus using the user's own credentials
    let pushedCount = 0;
    const unsyncedRows = await db.query<{
      id: number;
      date: string;
      startTime: string | null;
      endTime: string | null;
      durationMinutes: number | null;
      category: string | null;
      project: string | null;
      description: string | null;
      output: string | null;
      notes: string | null;
      assignee: string | null;
    }>(
      'SELECT "id", "date", "startTime", "endTime", "durationMinutes", "category", "project", "description", "output", "notes", "assignee" FROM "WorkLog" WHERE "deletedAt" IS NULL AND COALESCE("sicmundusEntryId", \'\') = \'\' AND "company" = ? AND "workspaceId" = CAST(? AS INTEGER) ORDER BY "date" DESC, "id" DESC LIMIT 50',
      [targetCompany, targetWorkspaceId]
    );
    for (const row of unsyncedRows || []) {
      const pushRes = await autoSyncWorkLogToSicmundus({
        id: row.id,
        date: String(row.date || new Date().toISOString().slice(0, 10)),
        durationMinutes: Math.max(1, Number(row.durationMinutes || 60)),
        startTime: row.startTime || undefined,
        endTime: row.endTime || undefined,
        project: row.project || undefined,
        description: row.description || undefined,
        notes: row.notes || row.output || undefined,
        category: row.category || undefined,
        assignee: row.assignee || undefined,
        username: customUser,
        password: customPass,
      });
      if (pushRes.success) pushedCount++;
    }

    const parts = [`${newlyImported} imported`, `${updatedCount} updated`];
    if (pushedCount > 0) parts.push(`${pushedCount} pushed`);
    if (prunedCount > 0) parts.push(`${prunedCount} removed`);

    return NextResponse.json({
      success: true,
      totalInSicmundus: entries.length,
      newlyImported,
      updatedCount,
      pushedCount,
      prunedCount,
      message: `Sync completed! ${parts.join(", ")}.`,
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error("[Sync Sicmundus Route] Error:", errorMsg);
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
