import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope } from "@/lib/data-helpers";
import { db } from "@/lib/db";
import { humanizeErrorMessage } from "@/lib/error-utils";

export const dynamic = "force-dynamic";

async function findOwnedThread(threadId: number, userId: number, wsId: number | null, company: string) {
  return db.get<{ id: number; title: string; createdAt: string; updatedAt: string }>(
    wsId
      ? `SELECT "id", "title", "createdAt", "updatedAt"
         FROM "QaChatThread"
         WHERE "id" = CAST(? AS INTEGER) AND "userId" = CAST(? AS INTEGER) AND "workspaceId" = CAST(? AS INTEGER) AND "deletedAt" IS NULL
         LIMIT 1`
      : `SELECT "id", "title", "createdAt", "updatedAt"
         FROM "QaChatThread"
         WHERE "id" = CAST(? AS INTEGER) AND "userId" = CAST(? AS INTEGER) AND "company" = ? AND "deletedAt" IS NULL
         LIMIT 1`,
    wsId ? [threadId, userId, wsId] : [threadId, userId, company],
  );
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const threadId = Number(id);
  if (!Number.isFinite(threadId) || threadId <= 0) {
    return NextResponse.json({ error: "Invalid thread ID." }, { status: 400 });
  }

  try {
    const scope = getAccessScope(user);
    const thread = await findOwnedThread(threadId, user.id, scope.workspaceId ?? null, scope.company);
    if (!thread) {
      return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
    }

    const messages = await db.query<{
      id: number;
      role: string;
      content: string;
      images: string | null;
      model: string;
      createdAt: string;
    }>(
      `SELECT "id", "role", "content", "images", "model", "createdAt"
       FROM "QaChatMessage"
       WHERE "threadId" = CAST(? AS INTEGER)
       ORDER BY "id" ASC`,
      [threadId],
    );

    const normalized = messages.map((m) => {
      let images: string[] = [];
      if (m.images) {
        try {
          const parsed = JSON.parse(m.images);
          if (Array.isArray(parsed)) images = parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
        } catch {
          images = [];
        }
      }
      return { ...m, images };
    });

    return NextResponse.json(
      { data: { thread, messages: normalized } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[GET /api/ai/chat/[id]]", err);
    return NextResponse.json(
      { error: humanizeErrorMessage(err, "Failed to load chat thread.") },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const threadId = Number(id);
  if (!Number.isFinite(threadId) || threadId <= 0) {
    return NextResponse.json({ error: "Invalid thread ID." }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as { title?: string };
  const title = String(body.title || "").trim().slice(0, 120);
  if (!title) {
    return NextResponse.json({ error: "Title is required." }, { status: 400 });
  }

  try {
    const scope = getAccessScope(user);
    const thread = await findOwnedThread(threadId, user.id, scope.workspaceId ?? null, scope.company);
    if (!thread) {
      return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
    }

    await db.run(
      `UPDATE "QaChatThread" SET "title" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)`,
      [title, threadId],
    );

    return NextResponse.json({ data: { ...thread, title } });
  } catch (err) {
    console.error("[PATCH /api/ai/chat/[id]]", err);
    return NextResponse.json(
      { error: humanizeErrorMessage(err, "Failed to rename chat thread.") },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const threadId = Number(id);
  if (!Number.isFinite(threadId) || threadId <= 0) {
    return NextResponse.json({ error: "Invalid thread ID." }, { status: 400 });
  }

  try {
    const scope = getAccessScope(user);
    const thread = await findOwnedThread(threadId, user.id, scope.workspaceId ?? null, scope.company);
    if (!thread) {
      return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
    }

    await db.run(
      `UPDATE "QaChatThread" SET "deletedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)`,
      [threadId],
    );

    return NextResponse.json({ data: { deleted: true, id: threadId } });
  } catch (err) {
    console.error("[DELETE /api/ai/chat/[id]]", err);
    return NextResponse.json(
      { error: humanizeErrorMessage(err, "Failed to delete chat thread.") },
      { status: 500 },
    );
  }
}
