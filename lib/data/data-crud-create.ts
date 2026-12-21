import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { randomUUID } from "crypto";
import type { ModuleKey } from "@/lib/modules";
import { shouldIndexModule, syncSearchTokens } from "@/lib/search-index";
import { syncAssigneeFromUser } from "@/lib/user-assignee-sync";
import { generateDeploymentNotes } from "@/lib/deployment-notes";
import { generateTestPlanNotes } from "@/lib/test-plan-notes";
import {
  getWriteCompany,
  getWriteWorkspaceId,
  logActivity,
  makePublicToken,
  runInsert,
  runInsertReturningId,
  syncSprintFromTestPlan,
} from "@/lib/data-helpers";
import { invalidateDashboardCache } from "@/lib/data/data-dashboard-stats";
import { broadcastCriticalBug } from "@/lib/chat-broadcast";
import { calculateDurationFromTime, addMinutesToTime, normalizeTimeString } from "@/lib/utils";

type ModuleData = Record<string, unknown> & {
  company?: unknown;
};

function text(value: unknown) {
  return String(value ?? "");
}

function textOrEmpty(value: unknown) {
  const valueText = text(value).trim();
  return valueText === "undefined" || valueText === "null" ? "" : valueText;
}

export async function resolveProjectId(
  data: ModuleData,
  workspaceId: number | null,
  company: string,
): Promise<number | null> {
  if (typeof data.projectId === "number" && !isNaN(data.projectId) && data.projectId > 0) {
    return data.projectId;
  }
  if (typeof data.projectId === "string" && data.projectId.trim() !== "") {
    const parsed = parseInt(data.projectId, 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }
  const projectName = textOrEmpty(data.project);
  if (!projectName) return null;

  const proj = await db.get<{ id: number }>(
    workspaceId
      ? `SELECT "id" FROM "Project" WHERE (LOWER("name") = LOWER(?) OR LOWER("key") = LOWER(?)) AND "deletedAt" IS NULL AND "workspaceId" = ? LIMIT 1`
      : `SELECT "id" FROM "Project" WHERE (LOWER("name") = LOWER(?) OR LOWER("key") = LOWER(?)) AND "deletedAt" IS NULL${company ? ' AND "company" = ?' : ''} LIMIT 1`,
    workspaceId ? [projectName, projectName, workspaceId] : (company ? [projectName, projectName, company] : [projectName, projectName]),
  );
  return proj?.id ?? null;
}

async function syncSearchIndex(module: ModuleKey, company: string, entityId: string | number, data: Record<string, unknown>, workspaceId?: number | null) {
  if (!shouldIndexModule(module)) return;
  try {
    await syncSearchTokens(module, company, entityId, data, workspaceId);
  } catch (e) {
    console.warn(`syncSearchIndex failed for ${module}/${entityId} (non-critical):`, e);
  }
}

export async function createModuleRecord(module: ModuleKey, data: ModuleData) {
  const user = await getCurrentUser();
  const company = getWriteCompany(user, text(data.company));
  const workspaceId = getWriteWorkspaceId(user, typeof data.workspaceId === "number" ? data.workspaceId : null);
  const actor = user?.name || user?.email || "";

  // Sanitize: prevent literal "undefined"/"null" strings (from String(undefined)) being
  // stored. Genuine undefined/null values are left alone so downstream `?? default` /
  // `|| fallback` expressions in the insert lines still fire their defaults.
  for (const key of Object.keys(data)) {
    if (data[key] === "undefined" || data[key] === "null") {
      data[key] = "";
    }
  }

  switch (module) {
    case "test-plans": {
      const projectName = textOrEmpty(data.project);
      if (!projectName) {
        throw new Error("A valid project is required to create a Test Plan. Please select or create a project first.");
      }
      // Ensure the project is registered in Project table
      const existingProj = await db.get<{ id: number }>(
        workspaceId
          ? `SELECT "id" FROM "Project" WHERE LOWER("name") = LOWER(?) AND "deletedAt" IS NULL AND "workspaceId" = ? LIMIT 1`
          : `SELECT "id" FROM "Project" WHERE LOWER("name") = LOWER(?) AND "deletedAt" IS NULL${company ? ' AND "company" = ?' : ''} LIMIT 1`,
        workspaceId ? [projectName, workspaceId] : (company ? [projectName, company] : [projectName]),
      );
      let projectId: number | null = typeof data.projectId === "number" && data.projectId > 0 ? data.projectId : (existingProj?.id ?? null);
      if (!existingProj && !projectId) {
        const words = projectName.replace(/[^a-zA-Z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
        let key = words.length >= 2 ? words.map((w) => w[0]).join("").slice(0, 4).toUpperCase() : (words[0]?.slice(0, 4).toUpperCase() || "PRJ");
        if (key.length < 2) key = "PRJ";
        await db.run(
          `INSERT INTO "Project" ("name", "key", "company", "workspaceId", "status", "publicToken", "uuid")
           VALUES (?, ?, ?, ?, 'active', md5(random()::text || clock_timestamp()::text), ?)`,
          [projectName, key, company, workspaceId, randomUUID()],
        );
        const createdProj = await db.get<{ id: number }>(
          workspaceId
            ? `SELECT "id" FROM "Project" WHERE "name" = ? AND "workspaceId" = ? ORDER BY "id" DESC LIMIT 1`
            : `SELECT "id" FROM "Project" WHERE "name" = ?${company ? ' AND "company" = ?' : ''} ORDER BY "id" DESC LIMIT 1`,
          workspaceId ? [projectName, workspaceId] : (company ? [projectName, company] : [projectName]),
        );
        projectId = createdProj?.id ?? null;
      }

      const publicToken = textOrEmpty(data.publicToken) || makePublicToken();
      const notesInput = textOrEmpty(data.notes);
      const notes = notesInput ? notesInput : generateTestPlanNotes({
        title: text(data.title),
        project: projectName,
        sprint: text(data.sprint),
        status: text(data.status),
        startDate: text(data.startDate),
        endDate: text(data.endDate),
        scope: text(data.scope),
        assignee: text(data.assignee),
      });
      const res = await runInsert(
        `INSERT INTO "TestPlan" ("company", "workspaceId", "projectId", "publicToken", "title", "project", "sprint", "scope", "status", "startDate", "endDate", "notes", "assignee", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, projectId, publicToken, data.title, projectName, data.sprint ?? "", data.scope ?? "", data.status, data.startDate ?? "", data.endDate ?? "", notes, data.assignee ?? "", randomUUID()]
      );
      await logActivity(company, "TestPlan", String(data.title), "Created", `New test plan: ${data.title}`, actor, publicToken, workspaceId);
      invalidateDashboardCache(company);
      try {
        await syncSprintFromTestPlan({
          company,
          sprintName: textOrEmpty(data.sprint) || undefined,
          startDate: textOrEmpty(data.startDate) || undefined,
          endDate: textOrEmpty(data.endDate) || undefined,
          goal: textOrEmpty(data.title) || undefined,
          workspaceId,
        });
      } catch (e) {
        console.warn("syncSprintFromTestPlan failed (non-critical):", e);
      }
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "TestPlan" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("test-plans", company, Number(created.id), data, workspaceId);
      }
      return res;
    }
    case "test-cases": {
      const publicToken = textOrEmpty(data.publicToken) || makePublicToken();

      let targetSuiteId = textOrEmpty(data.testSuiteId);
      let existingSuite: { id: number; title: string } | null | undefined = null;
      if (targetSuiteId) {
        if (!isNaN(Number(targetSuiteId))) {
          existingSuite = await db.get<{ id: number; title: string }>(
            workspaceId
              ? `SELECT "id", "title" FROM "TestSuite" WHERE "id" = CAST(? AS INTEGER) AND "deletedAt" IS NULL AND "workspaceId" = ? LIMIT 1`
              : `SELECT "id", "title" FROM "TestSuite" WHERE "id" = CAST(? AS INTEGER) AND "deletedAt" IS NULL${company ? ' AND "company" = ?' : ''} LIMIT 1`,
            workspaceId ? [targetSuiteId, workspaceId] : (company ? [targetSuiteId, company] : [targetSuiteId])
          );
        } else {
          existingSuite = await db.get<{ id: number; title: string }>(
            workspaceId
              ? `SELECT "id", "title" FROM "TestSuite" WHERE "publicToken" = ? AND "deletedAt" IS NULL AND "workspaceId" = ? LIMIT 1`
              : `SELECT "id", "title" FROM "TestSuite" WHERE "publicToken" = ? AND "deletedAt" IS NULL${company ? ' AND "company" = ?' : ''} LIMIT 1`,
            workspaceId ? [targetSuiteId, workspaceId] : (company ? [targetSuiteId, company] : [targetSuiteId])
          );
        }
      }

      // If no valid suite found, automatically create the TestSuite so the flow starts from TestSuite!
      if (!existingSuite) {
        const autoSuiteTitle =
          textOrEmpty(data.suiteTitle) ||
          textOrEmpty(data.suiteName) ||
          (data.project ? `${data.project} Test Suite` : "General Test Suite");
        const suiteToken = makePublicToken();
        const projectId = await resolveProjectId(data, workspaceId, company);
        await runInsert(
          `INSERT INTO "TestSuite" ("company", "workspaceId", "projectId", "publicToken", "testPlanId", "title", "assignee", "status", "notes", "uuid")
           VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          [
            company,
            workspaceId,
            projectId,
            suiteToken,
            textOrEmpty(data.testPlanId),
            autoSuiteTitle,
            data.assignee ?? "",
            "Auto-created test suite",
            randomUUID(),
          ]
        );
        const createdSuite = await db.get<{ id: number; title: string }>(
          `SELECT "id", "title" FROM "TestSuite" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`,
          [company, suiteToken]
        );
        if (createdSuite?.id) {
          targetSuiteId = String(createdSuite.id);
          await logActivity(company, "TestSuite", autoSuiteTitle, "Created", `Suite auto-created: ${autoSuiteTitle}`, actor, suiteToken, workspaceId);
          await syncSearchIndex("test-suites", company, Number(createdSuite.id), { title: autoSuiteTitle, project: data.project }, workspaceId);
        }
      }

      const res = await runInsert(
        `INSERT INTO "TestCase" ("company", "workspaceId", "publicToken", "testSuiteId", "tcId", "typeCase", "preCondition", "caseName", "assignee", "testStep", "expectedResult", "actualResult", "status", "evidence", "priority", "category", "rationale", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, publicToken, targetSuiteId, data.tcId, data.typeCase, data.preCondition ?? "", data.caseName, data.assignee ?? "", data.testStep, data.expectedResult, data.actualResult ?? "", data.status || "Pending", data.evidence ?? "", data.priority ?? "Medium", data.category ?? "", data.rationale ?? "", randomUUID()]
      );
      await logActivity(company, "TestCase", String(data.tcId), "Created", `Added test case: ${data.tcId} - ${data.caseName}`, actor, publicToken, workspaceId);
      invalidateDashboardCache(company);
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "TestCase" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("test-cases", company, Number(created.id), data, workspaceId);
      }
      return res;
    }
    case "bugs": {
      const publicToken = makePublicToken();
      const projectId = await resolveProjectId(data, workspaceId, company);
      const lastDevRes = await db.get<{ suggestedDev?: string }>('SELECT "suggestedDev" FROM "Bug" WHERE "module" = ? AND "company" = ? ORDER BY "id" DESC LIMIT 1', [data.module, company]);
      const suggestedDev = textOrEmpty(data.suggestedDev) || lastDevRes?.suggestedDev || "";
      const bugId = await runInsertReturningId(
        `INSERT INTO "Bug" ("company", "workspaceId", "projectId", "publicToken", "project", "module", "bugType", "title", "preconditions", "stepsToReproduce", "expectedResult", "actualResult", "severity", "priority", "status", "evidence", "relatedItems", "suggestedDev", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, projectId, publicToken, data.project, data.module ?? "", data.bugType, data.title, data.preconditions ?? "", data.stepsToReproduce, data.expectedResult, data.actualResult, data.severity, data.priority, data.status, data.evidence ?? "", data.relatedItems ?? "", suggestedDev, randomUUID()],
        {
          query: `SELECT "id" FROM "Bug" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`,
          params: [company, publicToken],
        },
      );
      await logActivity(company, "Bug", String(data.title), "Created", `New bug recorded: ${data.title}`, actor, publicToken, workspaceId);
      void broadcastCriticalBug({
        company,
        workspaceId,
        title: String(data.title),
        severity: String(data.severity || ""),
        project: String(data.project || ""),
        actor,
        publicToken,
      });
      invalidateDashboardCache(company);
      if (bugId !== undefined) {
        await syncSearchIndex("bugs", company, bugId, data, workspaceId);
      }
      return { changes: 1, id: bugId, publicToken };
    }
    case "tasks": {
      const publicToken = makePublicToken();
      const projectId = await resolveProjectId(data, workspaceId, company);
      const res = await runInsert(
        `INSERT INTO "Task" ("company", "workspaceId", "projectId", "publicToken", "title", "project", "relatedFeature", "category", "status", "priority", "durationMinutes", "startDate", "endDate", "description", "acceptanceCriteria", "notes", "evidence", "relatedItems", "assignee", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, projectId, publicToken, data.title, data.project, data.relatedFeature ?? "", data.category || "Feature", data.status || "todo", data.priority || "P2", data.durationMinutes ? Number(data.durationMinutes) || 0 : 0, data.startDate ?? "", data.endDate ?? "", data.description ?? "", data.acceptanceCriteria ?? "", data.notes ?? "", data.evidence ?? "", data.relatedItems ?? "", data.assignee ?? "", randomUUID()],
      );
      await logActivity(company, "Task", String(data.title), "Created", `New task assigned: ${data.title}`, actor, publicToken, workspaceId);
      invalidateDashboardCache(company);
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "Task" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("tasks", company, Number(created.id), data, workspaceId);
      }
      return res;
    }
    case "test-sessions": {
      const publicToken = makePublicToken();
      const projectId = await resolveProjectId(data, workspaceId, company);
      const res = await runInsert(
        `INSERT INTO "TestSession" ("company", "workspaceId", "projectId", "publicToken", "date", "project", "sprint", "tester", "scope", "totalCases", "passed", "failed", "blocked", "result", "notes", "evidence", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, projectId, publicToken, data.date, data.project, data.sprint ?? "", data.tester, data.scope ?? "", data.totalCases ?? "", data.passed ?? "", data.failed ?? "", data.blocked ?? "", data.result, data.notes ?? "", data.evidence ?? "", randomUUID()]
      );
      await logActivity(company, "Session", text(data.date), "Executed", `Test execution session by ${data.tester} (${data.result})`, actor, publicToken, workspaceId);
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "TestSession" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("test-sessions", company, Number(created.id), data, workspaceId);
      }
      return res;
    }
    case "test-suites": {
      const publicToken = textOrEmpty(data.publicToken) || makePublicToken();
      let projectId = typeof data.projectId === "number" && data.projectId > 0 ? data.projectId : null;
      if (!projectId && data.testPlanId) {
        const tp = await db.get<{ projectId?: number }>(
          `SELECT "projectId" FROM "TestPlan" WHERE ("id"::text = ? OR "publicToken" = ? OR "uuid" = ?) LIMIT 1`,
          [String(data.testPlanId), String(data.testPlanId), String(data.testPlanId)],
        );
        projectId = tp?.projectId ?? null;
      }
      const res = await runInsert(
        `INSERT INTO "TestSuite" ("company", "workspaceId", "projectId", "publicToken", "testPlanId", "title", "assignee", "status", "notes", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, projectId, publicToken, data.testPlanId ?? "", data.title, data.assignee ?? "", data.status, data.notes ?? "", randomUUID()]
      );
      await logActivity(company, "TestSuite", String(data.title), "Created", `Suite created: ${data.title}`, actor, publicToken, workspaceId);
      invalidateDashboardCache(company);
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "TestSuite" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("test-suites", company, Number(created.id), data, workspaceId);
      }
      return res;
    }
    case "assignees": {
      const res = await runInsert(
        `INSERT INTO "Assignee" ("company", "workspaceId", "name", "role", "email", "skills", "status")
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, data.name, data.role ?? "", data.email ?? "", data.skills ?? "", data.status]
      );
      await logActivity(company, "Assignee", String(data.name), "Added", `New team member: ${data.name}`, actor, undefined, workspaceId);
      invalidateDashboardCache(company);
      return res;
    }
    case "users": {
      const existing = await db.get<{ id: number }>('SELECT "id" FROM "User" WHERE "email" = ?', [data.email]);
      if (existing) {
        throw new Error("Email address is already registered. Please use a different email.");
      }
      const { hashPassword } = await import("@/lib/auth-core");
      const hashedPassword = await hashPassword(text(data.password) || "password123");
      const res = await runInsert(
        `INSERT INTO "User" ("company", "workspaceId", "name", "email", "password", "role")
         VALUES (?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, data.name || data.email, data.email, hashedPassword, data.role || "user"]
      );
      const user2 = await db.get<{ id: number; company: string; name: string | null; email: string | null; role: string | null }>(
        'SELECT "id", "company", "name", "email", "role" FROM "User" WHERE "email" = ?',
        [data.email],
      );
      if (user2) {
        await syncAssigneeFromUser(user2);
        await syncSearchIndex("users", company, user2.id, user2, workspaceId);
        await syncSearchIndex("assignees", company, user2.id, { ...user2, status: "active" }, workspaceId);
      }
      await logActivity(company, "User", String(data.email), "Created", `Access granted for ${data.email}`, actor, undefined, workspaceId);
      invalidateDashboardCache(company);
      return res;
    }
    case "sprints": {
      const existingSprint = await db.get<{ id: number }>(
        workspaceId
          ? `SELECT "id" FROM "Sprint" WHERE LOWER(TRIM("name")) = LOWER(TRIM(?)) AND "workspaceId" = ? AND "deletedAt" IS NULL`
          : `SELECT "id" FROM "Sprint" WHERE LOWER(TRIM("name")) = LOWER(TRIM(?)) AND "company" = ? AND "deletedAt" IS NULL`,
        workspaceId ? [data.name, workspaceId] : [data.name, company],
      );
      if (existingSprint) {
        throw new Error("A sprint with this name already exists. Please use a different name.");
      }
      const publicToken = makePublicToken();
      const projectId = typeof data.projectId === "number" && data.projectId > 0 ? data.projectId : null;
      const res = await runInsert(
        `INSERT INTO "Sprint" ("company", "workspaceId", "projectId", "publicToken", "name", "startDate", "endDate", "status", "goal", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, projectId, publicToken, data.name, data.startDate ?? "", data.endDate ?? "", data.status, data.goal ?? "", randomUUID()]
      );
      await logActivity(company, "Sprint", String(data.name), "Created", `Sprint ${data.name} started`, actor, publicToken, workspaceId);
      invalidateDashboardCache(company);
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "Sprint" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("sprints", company, Number(created.id), data, workspaceId);
      }
      return res;
    }
    case "meeting-notes": {
      const publicToken = textOrEmpty(data.publicToken) || makePublicToken();
      const res = await runInsert(
        `INSERT INTO "MeetingNote" ("company", "workspaceId", "publicToken", "date", "project", "title", "attendees", "content", "summary", "actionItems", "relatedItems", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, publicToken, data.date || new Date().toISOString(), data.project ?? "", data.title, data.attendees ?? "", data.content ?? "", data.content ?? "", data.actionItems ?? "", data.relatedItems ?? "", randomUUID()]
      );
      await logActivity(company, "MeetingNote", String(data.title), "Created", `Notes recorded for: ${data.title}`, actor, publicToken, workspaceId);
      invalidateDashboardCache(company);
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "MeetingNote" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("meeting-notes", company, Number(created.id), data, workspaceId);
      }
      return res;
    }
    case "deployments": {
      const publicToken = makePublicToken();
      const notes = generateDeploymentNotes(text(data.changelog));
      const env = textOrEmpty(data.environment);
      const dev = textOrEmpty(data.developer);
      const res = await runInsert(
        `INSERT INTO "Deployment" ("company", "workspaceId", "publicToken", "date", "version", "project", "environment", "developer", "changelog", "status", "notes", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, publicToken, data.date, data.version, data.project, env, dev, data.changelog ?? "", data.status, notes, randomUUID()]
      );
      await logActivity(company, "Deployment", String(data.version), "Deployed", `Deployment ${data.version} to ${env || "N/A"}: ${data.status}`, actor, publicToken, workspaceId);
      invalidateDashboardCache(company);
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "Deployment" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("deployments", company, Number(created.id), data, workspaceId);
      }
      return res;
    }
    case "work-logs": {
      const publicToken = makePublicToken();
      const projectId = await resolveProjectId(data, workspaceId, company);
      const assignee = data.assignee || actor;
      const rawDur = data.durationMinutes;
      let duration = 0;
      if (typeof rawDur === "number" && !isNaN(rawDur) && rawDur > 0) {
        duration = rawDur;
      } else if (typeof rawDur === "string" && rawDur.trim() !== "") {
        const parsed = parseInt(rawDur.replace(/\D+/g, ""), 10);
        if (!isNaN(parsed) && parsed > 0) duration = parsed;
      }
      if (duration === 0 && data.startTime && data.endTime) {
        duration = calculateDurationFromTime(data.startTime, data.endTime) ?? 0;
      }
      const startTime = data.startTime ? normalizeTimeString(data.startTime) : "";
      let endTime = data.endTime ? normalizeTimeString(data.endTime) : "";
      if (!endTime && startTime && duration > 0) {
        endTime = addMinutesToTime(startTime, duration) ?? "";
      }
      const res = await runInsert(
        `INSERT INTO "WorkLog" ("company", "workspaceId", "projectId", "publicToken", "date", "startTime", "endTime", "durationMinutes", "category", "project", "description", "output", "notes", "assignee", "uuid")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [company, workspaceId, projectId, publicToken, data.date, startTime, endTime, duration, data.category, data.project, data.description, data.output ?? "", data.notes ?? "", assignee, randomUUID()]
      );
      await logActivity(company, "WorkLog", String(data.date), "Created", `Work log: ${startTime || "Direct"}-${endTime || `${duration}m`} ${data.category} (${data.project})`, actor, publicToken, workspaceId);
      invalidateDashboardCache(company);
      const created = await db.get<{ id?: number | string }>(`SELECT "id" FROM "WorkLog" WHERE "company" = ? AND "publicToken" = ? ORDER BY "id" DESC LIMIT 1`, [company, publicToken]);
      if (created?.id !== undefined) {
        await syncSearchIndex("work-logs", company, Number(created.id), data, workspaceId);

        // Auto-sync to Sicmundus in background/inline so user simply logs in Aksora
        try {
          const { autoSyncWorkLogToSicmundus } = await import("@/lib/sicmundus");
          await autoSyncWorkLogToSicmundus({
            id: created.id,
            date: String(data.date || new Date().toISOString().slice(0, 10)),
            durationMinutes: duration,
            startTime,
            endTime,
            project: String(data.project || ""),
            description: String(data.description || ""),
            notes: String(data.notes || data.output || ""),
            category: String(data.category || ""),
            assignee: String(assignee || ""),
            username: typeof data.sicmundusUsername === "string" ? data.sicmundusUsername.trim() || undefined : undefined,
            password: typeof data.sicmundusPassword === "string" ? data.sicmundusPassword || undefined : undefined,
          });
        } catch (err) {
          console.warn("[Create WorkLog] Auto-sync to Sicmundus non-blocking failure:", err);
        }
      }
      return res;
    }
    default:
      return null;
  }
}
