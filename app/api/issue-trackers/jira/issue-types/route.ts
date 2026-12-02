import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope } from "@/lib/data-helpers";
import { db } from "@/lib/db";
import { fetchJiraIssueTypes, getTracker, parseConfig, type TrackerRow } from "@/lib/issue-trackers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const scope = getAccessScope(user);
  if (!scope.workspaceId) return NextResponse.json({ data: [] });

  const { searchParams } = new URL(request.url);
  const trackerIdParam = searchParams.get("trackerId");

  let tracker: TrackerRow | undefined = undefined;
  if (trackerIdParam && Number.isInteger(Number(trackerIdParam))) {
    tracker = await getTracker(Number(trackerIdParam), ` AND "workspaceId" = ?`, [scope.workspaceId]);
  }

  if (!tracker) {
    tracker = await db.get<TrackerRow>(
      `SELECT * FROM "IssueTracker" WHERE "workspaceId" = ? AND "kind" = 'jira' AND "enabled" = 1 AND "deletedAt" IS NULL ORDER BY "id" ASC LIMIT 1`,
      [scope.workspaceId],
    );
  }

  if (!tracker || !tracker.enabled || tracker.kind !== "jira") {
    return NextResponse.json({ data: [], connected: false });
  }

  try {
    const cfg = parseConfig(tracker, "jira");
    const issueTypes = await fetchJiraIssueTypes(tracker);
    return NextResponse.json({
      data: issueTypes,
      defaultIssueType: cfg.issueType || "Bug",
      connected: true,
    });
  } catch {
    return NextResponse.json({ data: ["Bug"], defaultIssueType: "Bug", connected: true });
  }
}
