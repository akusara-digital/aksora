import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope, logActivity } from "@/lib/data-helpers";
import { isManagementAdmin } from "@/lib/roles";

const CreateCommentSchema = z.object({
  entityType: z.enum(["Task", "Bug", "TestCase"]),
  entityId: z.string().trim().min(1).max(120),
  parentId: z.number().int().positive().nullable().optional(),
  body: z.string().trim().min(1, "Comment cannot be empty").max(2000),
});

type WorkspaceMemberRow = {
  id: number;
  name: string;
  email: string;
};

async function getWorkspaceMembers(workspaceId: number | null, company: string): Promise<WorkspaceMemberRow[]> {
  if (workspaceId) {
    return db.query<WorkspaceMemberRow>(
      `SELECT DISTINCT u."id", COALESCE(NULLIF(TRIM(u."name"), ''), u."email") as "name", u."email"
       FROM "User" u
       LEFT JOIN "WorkspaceMembership" wm ON wm."userId" = u."id" AND wm."workspaceId" = CAST(? AS INTEGER)
       WHERE u."deletedAt" IS NULL
         AND (u."workspaceId" = CAST(? AS INTEGER) OR (wm."workspaceId" = CAST(? AS INTEGER) AND COALESCE(wm."status", 'active') = 'active'))
       ORDER BY "name" ASC
       LIMIT 100`,
      [workspaceId, workspaceId, workspaceId],
    );
  }
  return db.query<WorkspaceMemberRow>(
    `SELECT DISTINCT "id", COALESCE(NULLIF(TRIM("name"), ''), "email") as "name", "email"
     FROM "User"
     WHERE "deletedAt" IS NULL AND "company" = ?
     ORDER BY "name" ASC
     LIMIT 100`,
    [company],
  );
}

function extractMentions(body: string, members: WorkspaceMemberRow[]) {
  const lowerBody = body.toLowerCase();
  const matched: Array<{ userId: number; name: string; email: string }> = [];
  for (const m of members) {
    const nameToken = `@${m.name.toLowerCase()}`;
    const firstWordToken = `@${m.name.split(/\s+/)[0]?.toLowerCase() ?? ""}`;
    const emailToken = `@${m.email.toLowerCase()}`;
    if (
      (m.name && lowerBody.includes(nameToken)) ||
      (firstWordToken.length > 2 && lowerBody.includes(firstWordToken)) ||
      (m.email && lowerBody.includes(emailToken))
    ) {
      matched.push({ userId: m.id, name: m.name, email: m.email });
    }
  }
  return matched;
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const entityType = req.nextUrl.searchParams.get("entityType") || "";
  const entityId = req.nextUrl.searchParams.get("entityId") || "";
  if (!["Task", "Bug", "TestCase"].includes(entityType) || !entityId.trim()) {
    return NextResponse.json({ error: "Invalid entityType or entityId" }, { status: 400 });
  }

  const { andWhere, params, workspaceId } = getAccessScope(user);
  const [comments, members] = await Promise.all([
    db.query<Record<string, unknown>>(
      `SELECT "id", "entityType", "entityId", "parentId", "authorId", "authorName", "authorEmail", "body", "mentions", "createdAt"
       FROM "ItemComment"
       WHERE "deletedAt" IS NULL
         AND "entityType" = ?
         AND "entityId" = ?
         ${andWhere}
       ORDER BY "createdAt" ASC, "id" ASC`,
      [entityType, entityId.trim(), ...params],
    ),
    getWorkspaceMembers(workspaceId, user.company || ""),
  ]);

  return NextResponse.json({ data: { comments, members } });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const json = await req.json().catch(() => null);
  const parsed = CreateCommentSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const { entityType, entityId, parentId, body } = parsed.data;
  const { workspaceId } = getAccessScope(user);
  const company = user.company || "";
  const members = await getWorkspaceMembers(workspaceId, company);
  const mentions = extractMentions(body, members).filter((m) => m.userId !== user.id);

  const inserted = await db.get<Record<string, unknown>>(
    `INSERT INTO "ItemComment" ("company", "workspaceId", "entityType", "entityId", "parentId", "authorId", "authorName", "authorEmail", "body", "mentions")
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING "id", "entityType", "entityId", "parentId", "authorId", "authorName", "authorEmail", "body", "mentions", "createdAt"`,
    [
      company,
      workspaceId,
      entityType,
      entityId,
      parentId ?? null,
      user.id,
      user.name || user.email || "Member",
      user.email || "",
      body,
      JSON.stringify(mentions),
    ],
  );

  await logActivity(
    company,
    entityType,
    `#${entityId}`,
    "Commented",
    `Commented on ${entityType} #${entityId}${mentions.length > 0 ? ` (mentioned ${mentions.map((m) => m.name).join(", ")})` : ""}`,
    user.name || user.email || "Member",
    undefined,
    workspaceId,
  );

  return NextResponse.json({ data: inserted }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = Number(req.nextUrl.searchParams.get("id") || 0);
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid comment id" }, { status: 400 });
  }

  const { andWhere, params } = getAccessScope(user);
  const existing = await db.get<{ id: number; authorId: number }>(
    `SELECT "id", "authorId" FROM "ItemComment" WHERE "id" = ? AND "deletedAt" IS NULL ${andWhere}`,
    [id, ...params],
  );
  if (!existing) {
    return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  }

  const canDelete = existing.authorId === user.id || isManagementAdmin(user.role, user.company);
  if (!canDelete) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await db.run(`UPDATE "ItemComment" SET "deletedAt" = CURRENT_TIMESTAMP WHERE "id" = ?`, [id]);
  return NextResponse.json({ data: { deleted: true } });
}
