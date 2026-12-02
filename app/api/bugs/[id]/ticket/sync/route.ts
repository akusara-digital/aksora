import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope, logActivity } from "@/lib/data-helpers";
import { normalizeRole } from "@/lib/roles";
import { fetchTicketStatus, resolveJiraAssigneeToSuggestedDev } from "@/lib/issue-trackers";
import { findTrackerForTicket } from "@/lib/issue-tracker-sync";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (normalizeRole(user.role) === "guest") return NextResponse.json({ error: "Guests have read-only access." }, { status: 403 });

  const scope = getAccessScope(user);
  const bugId = Number((await params).id);
  if (!Number.isInteger(bugId)) return NextResponse.json({ error: "Bug not found." }, { status: 404 });

  const bug = await db.get<{
    id: number;
    company: string;
    workspaceId: number | null;
    publicToken: string;
    title: string;
    status: string;
    priority?: string | null;
    suggestedDev?: string | null;
    externalTicket?: string;
  }>(
    `SELECT "id", "company", "workspaceId", "publicToken", "title", "status", "priority", "suggestedDev", "externalTicket"
     FROM "Bug" WHERE "id" = ? AND "deletedAt" IS NULL${scope.andWhere}`,
    [bugId, ...scope.params],
  );
  if (!bug) return NextResponse.json({ error: "Bug not found." }, { status: 404 });
  if (!bug.externalTicket || !bug.externalTicket.trim()) {
    return NextResponse.json({ error: "Bug has no linked external ticket." }, { status: 400 });
  }

  const tracker = await findTrackerForTicket(bug.workspaceId, bug.company, bug.externalTicket);
  if (!tracker || !tracker.enabled) {
    return NextResponse.json({ error: "No enabled issue tracker found in this workspace." }, { status: 404 });
  }

  try {
    const result = await fetchTicketStatus(tracker, bug.externalTicket);
    const prevStatus = bug.status;
    const newStatus = result.mappedStatus;
    const prevDev = (bug.suggestedDev || "").trim();
    const resolvedDev = await resolveJiraAssigneeToSuggestedDev(
      bug.workspaceId,
      bug.company,
      result.assigneeName,
      result.assigneeEmail,
    );
    const newSuggestedDev = resolvedDev || prevDev;
    const prevTitle = (bug.title || "").trim();
    const newTitle = result.title?.trim() || prevTitle;
    const prevPriority = (bug.priority || "").trim();
    const newPriority = result.mappedPriority || prevPriority;

    const statusChanged = prevStatus !== newStatus;
    const devChanged = Boolean(resolvedDev) && resolvedDev !== prevDev;
    const titleChanged = Boolean(result.title) && newTitle !== prevTitle;
    const priorityChanged = Boolean(result.mappedPriority) && newPriority !== prevPriority;

    if (statusChanged || devChanged || titleChanged || priorityChanged) {
      await db.run(
        `UPDATE "Bug" SET "status" = ?, "suggestedDev" = ?, "title" = ?, "priority" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = ?`,
        [newStatus, newSuggestedDev, newTitle, newPriority, bug.id],
      );
      const changes: string[] = [];
      if (statusChanged) changes.push(`status "${prevStatus}" -> "${newStatus}" (${tracker.kind}: "${result.statusName}")`);
      if (devChanged) changes.push(`suggested dev "${prevDev || "-"}" -> "${newSuggestedDev}"`);
      if (titleChanged) changes.push(`title updated`);
      if (priorityChanged) changes.push(`priority "${prevPriority || "-"}" -> "${newPriority}"`);
      await logActivity(
        bug.company,
        "Bug",
        String(bug.id),
        "Ticket synced",
        `Synced ${tracker.kind} ${result.key}: ${changes.join(", ")}`,
        user.name,
        bug.publicToken,
        bug.workspaceId,
      );
    }

    return NextResponse.json({
      data: {
        key: result.key,
        trackerKind: tracker.kind,
        statusName: result.statusName,
        previousStatus: prevStatus,
        newStatus,
        suggestedDev: newSuggestedDev,
        title: newTitle,
        priority: newPriority,
        statusChanged,
        devChanged,
        titleChanged,
        priorityChanged,
        changed: statusChanged || devChanged || titleChanged || priorityChanged,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to sync ticket status." }, { status: 502 });
  }
}
