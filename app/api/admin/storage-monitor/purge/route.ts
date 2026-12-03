import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isPlatformOwnerEmail } from "@/lib/platform-owner";

export const dynamic = "force-dynamic";

const PURGE_TABLES = ["Bug", "TestCase", "Task", "TestSuite", "TestPlan"] as const;

export async function POST() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPlatformOwnerEmail(user.email)) {
    return NextResponse.json({ error: "Forbidden: restricted to platform owner." }, { status: 403 });
  }

  const deleted: Record<string, number> = {};
  let totalDeleted = 0;

  for (const table of PURGE_TABLES) {
    try {
      const rows = await db.query<{ id: number }>(
        `DELETE FROM "${table}" WHERE "deletedAt" IS NOT NULL AND "deletedAt" < NOW() - INTERVAL '30 days' RETURNING "id"`,
      );
      deleted[table] = rows.length;
      totalDeleted += rows.length;
    } catch {
      deleted[table] = 0;
    }
  }

  return NextResponse.json({ data: { totalDeleted, deleted } });
}
