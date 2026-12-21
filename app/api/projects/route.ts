import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope, logActivity } from "@/lib/data-helpers";
import { db } from "@/lib/db";
import { invalidateDashboardCache } from "@/lib/data/data-dashboard-stats";
import { filterAccessibleProjects } from "@/lib/project-access";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { andWhere, params } = getAccessScope(user);

  try {
    const projects = await db.query<{
      id: number;
      name: string;
      key: string;
      description: string;
      status: string;
      accessMode: string;
      publicToken: string;
      createdAt: string;
      updatedAt: string;
      planCount: number;
      bugCount: number;
      taskCount: number;
      workLogMinutes: number;
    }>(
      `SELECT p."id", p."name", p."key", p."description", p."status", COALESCE(p."accessMode", 'workspace') as "accessMode", p."publicToken", p."createdAt", p."updatedAt",
        (SELECT COUNT(*) FROM "TestPlan" tp WHERE LOWER(tp."project") = LOWER(p."name") AND tp."workspaceId" = p."workspaceId" AND tp."deletedAt" IS NULL) as "planCount",
        (SELECT COUNT(*) FROM "Bug" b WHERE LOWER(b."project") = LOWER(p."name") AND b."workspaceId" = p."workspaceId" AND b."deletedAt" IS NULL) as "bugCount",
        (SELECT COUNT(*) FROM "Task" t WHERE LOWER(t."project") = LOWER(p."name") AND t."workspaceId" = p."workspaceId" AND t."deletedAt" IS NULL) as "taskCount",
        (SELECT COALESCE(SUM(w."durationMinutes"), 0) FROM "WorkLog" w WHERE (w."projectId" = p."id" OR LOWER(w."project") = LOWER(p."name")) AND w."workspaceId" = p."workspaceId" AND w."deletedAt" IS NULL) as "workLogMinutes"
       FROM "Project" p
       WHERE p."deletedAt" IS NULL${andWhere}
       ORDER BY p."createdAt" DESC, p."id" DESC`,
      params,
    );

    const accessibleProjects = await filterAccessibleProjects(user, projects);

    return NextResponse.json(
      { data: accessibleProjects },
      {
        headers: {
          "Cache-Control": "private, max-age=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (err) {
    console.error("Failed to fetch projects:", err);
    return NextResponse.json({ error: "Failed to fetch projects" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null) as {
    name?: string;
    key?: string;
    description?: string;
  } | null;

  const name = String(body?.name || "").trim();
  if (!name) {
    return NextResponse.json({ error: "Project name is required." }, { status: 400 });
  }

  const { andWhere, params, company, workspaceId } = getAccessScope(user);

  try {
    // Check duplicate project name within workspace
    const existing = await db.get<{ id: number }>(
      `SELECT "id" FROM "Project" WHERE LOWER("name") = LOWER(?) AND "deletedAt" IS NULL${andWhere} LIMIT 1`,
      [name, ...params],
    );

    if (existing) {
      return NextResponse.json(
        { error: `A project with the name "${name}" already exists.` },
        { status: 400 },
      );
    }

    // Generate project key if not provided
    let key = String(body?.key || "").replace(/[^a-zA-Z0-9]/g, "").trim().toUpperCase().slice(0, 4);
    if (!key) {
      const words = name.replace(/[^a-zA-Z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        key = words.map((w) => w[0]).join("").slice(0, 4).toUpperCase();
      } else if (words.length === 1) {
        key = words[0].slice(0, 4).toUpperCase();
      }
    }
    if (key.length < 2) key = "PRJ";

    const description = String(body?.description || "").trim();
    const actor = user.name || user.email || "";

    const inserted = await db.get<{
      id: number;
      name: string;
      key: string;
      description: string;
      status: string;
      publicToken: string;
      createdAt: string;
    }>(
      `INSERT INTO "Project" ("name", "key", "description", "company", "workspaceId", "status", "publicToken")
       VALUES (?, ?, ?, ?, ?, 'active', md5(random()::text || clock_timestamp()::text))
       RETURNING "id", "name", "key", "description", "status", "publicToken", "createdAt"`,
      [name, key, description, company, workspaceId],
    );

    if (inserted) {
      await logActivity(
        company,
        "Project",
        inserted.name,
        "Created",
        `Project "${inserted.name}" created`,
        actor,
        inserted.publicToken,
        workspaceId,
      );
    }

    invalidateDashboardCache(company);

    return NextResponse.json({ data: inserted }, { status: 201 });
  } catch (err) {
    console.error("Failed to create project:", err);
    return NextResponse.json({ error: "Failed to create project" }, { status: 500 });
  }
}
