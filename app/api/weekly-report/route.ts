import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope } from "@/lib/data-helpers";
import { codeFromId } from "@/lib/utils";

type CountRow = { count: number | string };
type SeverityRow = { name: string | null; count: number | string };
type ProjectRow = { name: string; count: number | string };
type AssigneeRow = { name: string; taskCount: number | string };
type ProjectNameRow = { name: string };

type WorkLogRow = {
  date: string;
  project: string | null;
  category: string | null;
  description: string | null;
  durationMinutes: number | string | null;
  assignee: string | null;
};

type BugRow = {
  id: number;
  title: string;
  severity: string;
  priority: string;
  project: string;
  status: string;
  externalTicket?: string | null;
  createdAt?: string | null;
};

type ClosedBugRow = {
  id: number;
  title: string;
  severity: string;
};

type TaskRow = {
  id: number;
  title: string;
  priority: string;
  status: string;
  project: string;
  assignee?: string | null;
};

type SessionRow = {
  id: number;
  date: string;
  tester: string;
  scope: string;
  totalCases: number | string;
  passed: number | string;
  failed: number | string;
  blocked: number | string;
  result: string;
};

type SprintRow = {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  goal: string;
};

type ActivityRow = {
  entityType: string;
  action: string;
  summary: string;
  createdAt: string;
};

function getMonday(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setDate(diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function toDateStr(d: Date): string {
  return d.toISOString().split("T")[0];
}

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const scope = getAccessScope(user);
    const andScope = scope.andWhere;
    const cp: unknown[] = scope.params;

    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const projectParam = (searchParams.get("project") || "").trim();
    const projectFilter = projectParam && projectParam !== "all" ? projectParam : "";

    let fromDate: string;
    let toDate: string;

    if (fromParam && toParam) {
      fromDate = fromParam;
      toDate = toParam;
    } else {
      const monday = getMonday(new Date());
      const sunday = new Date(monday);
      sunday.setDate(sunday.getDate() + 6);
      fromDate = toDateStr(monday);
      toDate = toDateStr(sunday);
    }

    const dp = [fromDate, toDate];
    const andProject = projectFilter ? ` AND "project" = ?` : "";
    const pp: unknown[] = projectFilter ? [projectFilter] : [];

    const [
      workLogs,
      projectCatalog,
      newBugs,
      closedBugs,
      openBugs,
      newTasks,
      doneTasks,
      openTasks,
      sessions,
      testCasesCreated,
      testCasesRun,
      bugsBySeverity,
      bugsByProject,
      topAssignees,
      activeSprints,
      recentActivity,
    ] = await Promise.all([
      db.query<WorkLogRow>(
        `SELECT date, project, category, description, "durationMinutes", assignee
         FROM "WorkLog"
         WHERE "deletedAt" IS NULL AND date >= ? AND date <= ?${andScope}${andProject}
         ORDER BY date DESC, id DESC`,
        [...dp, ...cp, ...pp],
      ),
      db.query<ProjectNameRow>(
        `SELECT DISTINCT name FROM (
           SELECT name FROM "Project" WHERE "deletedAt" IS NULL${andScope}
           UNION
           SELECT DISTINCT project AS name FROM "WorkLog" WHERE "deletedAt" IS NULL AND COALESCE(project, '') != ''${andScope}
           UNION
           SELECT DISTINCT project AS name FROM "Bug" WHERE "deletedAt" IS NULL AND COALESCE(project, '') != ''${andScope}
         ) AS all_projects
         WHERE COALESCE(name, '') != ''
         ORDER BY name ASC`,
        [...cp, ...cp, ...cp],
      ),
      db.query<BugRow>(
        `SELECT id, title, severity, priority, project, status, "externalTicket", "createdAt"
         FROM "Bug"
         WHERE "deletedAt" IS NULL AND date("createdAt") >= ? AND date("createdAt") <= ?${andScope}${andProject}
         ORDER BY "createdAt" DESC`,
        [...dp, ...cp, ...pp],
      ),
      db.query<ClosedBugRow>(
        `SELECT id, title, severity
         FROM "Bug"
         WHERE "deletedAt" IS NULL AND status IN ('closed','fixed') AND date("updatedAt") >= ? AND date("updatedAt") <= ?${andScope}${andProject}`,
        [...dp, ...cp, ...pp],
      ),
      db.query<CountRow>(
        `SELECT COUNT(*) as count
         FROM "Bug"
         WHERE "deletedAt" IS NULL AND status = 'open' AND date("createdAt") >= ? AND date("createdAt") <= ?${andScope}${andProject}`,
        [...dp, ...cp, ...pp],
      ),
      db.query<TaskRow>(
        `SELECT id, title, priority, status, project, assignee
         FROM "Task"
         WHERE "deletedAt" IS NULL AND date("createdAt") >= ? AND date("createdAt") <= ?${andScope}${andProject}
         ORDER BY "createdAt" DESC`,
        [...dp, ...cp, ...pp],
      ),
      db.query<CountRow>(
        `SELECT COUNT(*) as count
         FROM "Task"
         WHERE "deletedAt" IS NULL AND status = 'done' AND date("updatedAt") >= ? AND date("updatedAt") <= ?${andScope}${andProject}`,
        [...dp, ...cp, ...pp],
      ),
      db.query<CountRow>(
        `SELECT COUNT(*) as count
         FROM "Task"
         WHERE "deletedAt" IS NULL AND status != 'done' AND date("createdAt") >= ? AND date("createdAt") <= ?${andScope}${andProject}`,
        [...dp, ...cp, ...pp],
      ),
      db.query<SessionRow>(
        `SELECT id, date, tester, scope, "totalCases", passed, failed, blocked, result
         FROM "TestSession"
         WHERE "deletedAt" IS NULL AND date >= ? AND date <= ?${andScope}${andProject}
         ORDER BY date DESC`,
        [...dp, ...cp, ...pp],
      ),
      db.query<CountRow>(
        `SELECT COUNT(*) as count
         FROM "TestCase"
         WHERE "deletedAt" IS NULL AND date("createdAt") >= ? AND date("createdAt") <= ?${andScope}`,
        [...dp, ...cp],
      ),
      db.query<CountRow>(
        `SELECT COUNT(*) as count
         FROM "TestCase"
         WHERE "deletedAt" IS NULL AND date("updatedAt") >= ? AND date("updatedAt") <= ? AND status != 'Pending'${andScope}`,
        [...dp, ...cp],
      ),
      db.query<SeverityRow>(
        `SELECT COALESCE(NULLIF(severity, ''), 'unknown') as name, COUNT(*) as count
         FROM "Bug"
         WHERE "deletedAt" IS NULL AND date("createdAt") >= ? AND date("createdAt") <= ?${andScope}${andProject}
         GROUP BY COALESCE(NULLIF(severity, ''), 'unknown')
         ORDER BY count DESC`,
        [...dp, ...cp, ...pp],
      ),
      db.query<ProjectRow>(
        `SELECT project as name, COUNT(*) as count
         FROM "Bug"
         WHERE "deletedAt" IS NULL AND date("createdAt") >= ? AND date("createdAt") <= ?${andScope}${andProject}
         GROUP BY project
         ORDER BY count DESC
         LIMIT 8`,
        [...dp, ...cp, ...pp],
      ),
      db.query<AssigneeRow>(
        `
        SELECT name, SUM(taskCount) as taskCount
        FROM (
          SELECT assignee as name, COUNT(*) as taskCount
          FROM "Task"
          WHERE "deletedAt" IS NULL AND assignee != '' AND date("updatedAt") >= ? AND date("updatedAt") <= ?${andScope}${andProject}
          GROUP BY assignee
          UNION ALL
          SELECT "suggestedDev" as name, COUNT(*) as taskCount
          FROM "Bug"
          WHERE "deletedAt" IS NULL AND "suggestedDev" != '' AND date("updatedAt") >= ? AND date("updatedAt") <= ?${andScope}${andProject}
          GROUP BY "suggestedDev"
        ) as combined
        GROUP BY name
        ORDER BY taskCount DESC
        LIMIT 5
        `,
        [...dp, ...cp, ...pp, ...dp, ...cp, ...pp],
      ),
      db.query<SprintRow>(
        `SELECT id, name, "startDate", "endDate", status, goal
         FROM "Sprint"
         WHERE COALESCE("startDate",'') != '' AND "startDate" <= ? AND COALESCE("endDate","startDate") >= ?${andScope}
         LIMIT 5`,
        [toDate, fromDate, ...cp],
      ),
      db.query<ActivityRow>(
        `SELECT "entityType", action, summary, "createdAt"
         FROM "ActivityLog"
         WHERE date("createdAt") >= ? AND date("createdAt") <= ?${andScope}
         ORDER BY "createdAt" DESC
         LIMIT 20`,
        [...dp, ...cp],
      ),
    ]);

    // Aggregate WorkLogs by project
    const uniqueWorkDays = new Set<string>();
    const projectMap = new Map<
      string,
      { project: string; totalMinutes: number; entriesCount: number; days: Set<string>; highlights: Set<string> }
    >();
    let totalWorkMinutes = 0;

    for (const wl of workLogs) {
      const mins = Math.max(0, Number(wl.durationMinutes ?? 0) || 0);
      totalWorkMinutes += mins;
      if (wl.date) uniqueWorkDays.add(wl.date);
      const proj = (wl.project || "Unassigned").trim() || "Unassigned";
      let bucket = projectMap.get(proj);
      if (!bucket) {
        bucket = { project: proj, totalMinutes: 0, entriesCount: 0, days: new Set(), highlights: new Set() };
        projectMap.set(proj, bucket);
      }
      bucket.totalMinutes += mins;
      bucket.entriesCount += 1;
      if (wl.date) bucket.days.add(wl.date);
      const desc = (wl.description || "").trim();
      if (desc && bucket.highlights.size < 4) {
        bucket.highlights.add(desc);
      }
    }

    const workLogByProject = Array.from(projectMap.values())
      .map((b) => ({
        project: b.project,
        totalMinutes: b.totalMinutes,
        entriesCount: b.entriesCount,
        daysCount: b.days.size,
        sharePercent: totalWorkMinutes > 0 ? Math.round((b.totalMinutes / totalWorkMinutes) * 100) : 0,
        highlights: Array.from(b.highlights),
      }))
      .sort((a, b) => b.totalMinutes - a.totalMinutes);

    const totalSessionPassed = sessions.reduce((sum, row) => sum + Number(row.passed ?? 0), 0);
    const totalSessionCases = sessions.reduce((sum, row) => sum + Number(row.totalCases ?? 0), 0);

    return NextResponse.json({
      period: {
        from: fromDate,
        to: toDate,
      },
      projectFilter: projectFilter || "all",
      availableProjects: projectCatalog.map((r) => r.name).filter(Boolean),
      summary: {
        totalWorkMinutes,
        totalWorkEntries: workLogs.length,
        workingDays: uniqueWorkDays.size,
        newBugs: newBugs.length,
        closedBugs: closedBugs.length,
        openBugs: Number(openBugs[0]?.count ?? 0),
        newTasks: newTasks.length,
        doneTasks: Number(doneTasks[0]?.count ?? 0),
        openTasks: Number(openTasks[0]?.count ?? 0),
        sessions: sessions.length,
        testCasesCreated: Number(testCasesCreated[0]?.count ?? 0),
        testCasesRun: Number(testCasesRun[0]?.count ?? 0),
        passRate: totalSessionCases > 0 ? Math.round((totalSessionPassed / totalSessionCases) * 100) : null,
      },
      workLogByProject,
      newBugs: newBugs.map((bug) => ({
        id: bug.id,
        code: codeFromId("BUG", Number(bug.id)),
        title: bug.title,
        severity: bug.severity,
        priority: bug.priority,
        project: bug.project,
        status: bug.status,
        externalTicket: bug.externalTicket || undefined,
      })),
      closedBugs: closedBugs.map((bug) => ({
        id: bug.id,
        code: codeFromId("BUG", Number(bug.id)),
        title: bug.title,
        severity: bug.severity,
      })),
      newTasks: newTasks.map((task) => ({
        id: task.id,
        code: codeFromId("TASK", Number(task.id)),
        title: task.title,
        priority: task.priority,
        status: task.status,
        project: task.project,
        assignee: task.assignee || undefined,
      })),
      bugsBySeverity: bugsBySeverity.map((row) => ({
        name: row.name ?? "unknown",
        count: Number(row.count ?? 0),
      })),
      bugsByProject: bugsByProject.map((row) => ({
        name: row.name,
        count: Number(row.count ?? 0),
      })),
      topAssignees: topAssignees.map((row) => ({
        name: row.name,
        count: Number(row.taskCount ?? 0),
      })),
      activeSprints,
      sessions: sessions.map((session) => ({
        id: session.id,
        date: session.date,
        tester: session.tester,
        scope: session.scope,
        totalCases: Number(session.totalCases ?? 0),
        passed: Number(session.passed ?? 0),
        failed: Number(session.failed ?? 0),
        blocked: Number(session.blocked ?? 0),
        result: session.result,
      })),
      recentActivity: recentActivity.map((activity) => ({
        entityType: activity.entityType,
        action: activity.action,
        summary: activity.summary,
        createdAt: activity.createdAt,
      })),
    });
  } catch (err) {
    console.error("[weekly-report] Failed to load report:", err);
    return NextResponse.json({ error: "Unable to load report right now." }, { status: 500 });
  }
}
