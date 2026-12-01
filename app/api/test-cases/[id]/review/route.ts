import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope, logActivity } from "@/lib/data-helpers";

const ReviewSchema = z.object({
  reviewStatus: z.enum(["Draft", "In Review", "Approved", "Changes Requested"]),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid test case id" }, { status: 400 });
  }

  const json = await req.json().catch(() => null);
  const parsed = ReviewSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid review status" }, { status: 400 });
  }

  const { andWhere, params, company, workspaceId } = getAccessScope(user);
  const existing = await db.get<{ id: number; caseName: string }>(
    `SELECT "id", "caseName" FROM "TestCase" WHERE "id" = ? AND "deletedAt" IS NULL ${andWhere}`,
    [id, ...params],
  );
  if (!existing) {
    return NextResponse.json({ error: "Test case not found" }, { status: 404 });
  }

  const reviewer = user.name || user.email || "Reviewer";
  const { reviewStatus } = parsed.data;
  await db.run(
    `UPDATE "TestCase"
     SET "reviewStatus" = ?, "reviewedBy" = ?, "reviewedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
     WHERE "id" = ?`,
    [reviewStatus, reviewer, id],
  );

  await logActivity(
    company,
    "TestCase",
    existing.caseName,
    "Reviewed",
    `Set review status of "${existing.caseName}" to ${reviewStatus}`,
    reviewer,
    undefined,
    workspaceId,
  );

  return NextResponse.json({ data: { id, reviewStatus, reviewedBy: reviewer } });
}
