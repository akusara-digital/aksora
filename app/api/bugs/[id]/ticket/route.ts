import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope, logActivity } from "@/lib/data-helpers";
import { normalizeRole } from "@/lib/roles";
import { attachEvidenceToJira, createTicket, fetchTicketStatus, getTracker, jiraOrigin, parseConfig, resolveJiraAssigneeToSuggestedDev, secretOf, type TicketBug } from "@/lib/issue-trackers";
import { findTrackerForTicket, resolveJiraAccountId } from "@/lib/issue-tracker-sync";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  trackerId: z.coerce.number().int().positive().optional(),
  runUrl: z.string().url().optional(),
  environment: z.string().optional(),
  scope: z.string().optional(),
  assignee: z.string().optional(),
  assigneeName: z.string().optional(),
  issueType: z.string().optional(),
  evidence: z.string().optional(),
  title: z.string().optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (normalizeRole(user.role) === "guest") return NextResponse.json({ error: "Guests have read-only access." }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });

  const scope = getAccessScope(user);
  const bugId = Number((await params).id);
  if (!Number.isInteger(bugId)) return NextResponse.json({ error: "Bug not found." }, { status: 404 });

  const bug = await db.get<TicketBug & { company: string; workspaceId: number | null; suggestedDev?: string | null; externalTicket?: string }>(
    `SELECT "id", "company", "workspaceId", "publicToken", "title", "project", "module", "severity", "priority", "preconditions",
            "stepsToReproduce", "expectedResult", "actualResult", "evidence", "suggestedDev", "externalTicket"
     FROM "Bug" WHERE "id" = ? AND "deletedAt" IS NULL${scope.andWhere}`,
    [bugId, ...scope.params],
  );
  if (!bug) return NextResponse.json({ error: "Bug not found." }, { status: 404 });

  let tracker;
  if (parsed.data.trackerId) {
    tracker = await getTracker(parsed.data.trackerId, ` AND "workspaceId" = ?`, [bug.workspaceId ?? -1]);
  } else {
    // Fall back to active enabled Jira tracker for the bug's workspace
    tracker = await db.get<import("@/lib/issue-trackers").TrackerRow>(
      `SELECT * FROM "IssueTracker" WHERE "workspaceId" = ? AND "enabled" = 1 AND "deletedAt" IS NULL ORDER BY CASE WHEN "kind" = 'jira' THEN 0 ELSE 1 END, "id" ASC LIMIT 1`,
      [bug.workspaceId ?? -1],
    );
  }
  if (!tracker || !tracker.enabled) return NextResponse.json({ error: "No enabled issue tracker found in this workspace." }, { status: 404 });

  try {
    let resolvedAssignee = parsed.data.assignee?.trim() || "";
    if (tracker.kind === "jira" && resolvedAssignee && resolvedAssignee !== "Leave Unassigned") {
      if (resolvedAssignee.length < 16 && !resolvedAssignee.includes(":")) {
        resolvedAssignee = (await resolveJiraAccountId(tracker, resolvedAssignee, bug.workspaceId)) || resolvedAssignee;
      }
    }

    const ticket = await createTicket(tracker, bug, {
      runUrl: parsed.data.runUrl,
      environment: parsed.data.environment,
      scope: parsed.data.scope,
      assignee: resolvedAssignee || undefined,
      assigneeName: parsed.data.assigneeName,
      issueType: parsed.data.issueType,
    });
    const externalTicket = ticket.url || ticket.key;
    const rawAssignee = parsed.data.assigneeName || parsed.data.assignee;
    const resolvedDev = rawAssignee
      ? await resolveJiraAssigneeToSuggestedDev(bug.workspaceId, bug.company, rawAssignee)
      : "";
    const nextSuggestedDev = resolvedDev || (bug.suggestedDev || "").trim();
    await db.run(
      `UPDATE "Bug" SET "externalTicket" = ?, "suggestedDev" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = ?`,
      [externalTicket, nextSuggestedDev, bug.id],
    );
    await logActivity(
      bug.company,
      "Bug",
      String(bug.id),
      "Ticket created",
      `Created ${tracker.kind} ticket ${ticket.key} via "${tracker.name}"`,
      user.name,
      bug.publicToken,
      bug.workspaceId,
    );
    return NextResponse.json({ data: { ...ticket, externalTicket } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to create ticket." }, { status: 502 });
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const scope = getAccessScope(user);
  const bugId = Number((await params).id);
  if (!Number.isInteger(bugId)) return NextResponse.json({ error: "Bug not found." }, { status: 404 });

  const bug = await db.get<{ id: number; company: string; workspaceId: number | null; title: string; externalTicket?: string }>(
    `SELECT "id", "company", "workspaceId", "title", "externalTicket" FROM "Bug" WHERE "id" = ? AND "deletedAt" IS NULL${scope.andWhere}`,
    [bugId, ...scope.params],
  );
  if (!bug || !bug.externalTicket?.trim()) return NextResponse.json({ data: null });

  const tracker = await findTrackerForTicket(bug.workspaceId, bug.company, bug.externalTicket);
  if (!tracker || !tracker.enabled) return NextResponse.json({ data: null });

  try {
    const info = await fetchTicketStatus(tracker, bug.externalTicket);
    return NextResponse.json({ data: info });
  } catch {
    return NextResponse.json({ data: null });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (normalizeRole(user.role) === "guest") return NextResponse.json({ error: "Guests have read-only access." }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });

  const scope = getAccessScope(user);
  const bugId = Number((await params).id);
  if (!Number.isInteger(bugId)) return NextResponse.json({ error: "Bug not found." }, { status: 404 });

  const bug = await db.get<{ id: number; company: string; workspaceId: number | null; title: string; externalTicket?: string }>(
    `SELECT "id", "company", "workspaceId", "title", "externalTicket" FROM "Bug" WHERE "id" = ? AND "deletedAt" IS NULL${scope.andWhere}`,
    [bugId, ...scope.params],
  );
  if (!bug || !bug.externalTicket?.trim()) return NextResponse.json({ data: null });

  const tracker = await findTrackerForTicket(bug.workspaceId, bug.company, bug.externalTicket);
  if (!tracker || !tracker.enabled || tracker.kind !== "jira") return NextResponse.json({ data: null });

  try {
    const cfg = parseConfig(tracker, "jira");
    const origin = await jiraOrigin(cfg.host);
    const secret = secretOf(tracker);
    const match = bug.externalTicket.match(/([A-Z0-9]+-\d+)/i);
    const key = match ? match[1].toUpperCase() : bug.externalTicket.trim();

    const labels: string[] = [];
    if (parsed.data.environment) {
      const cleanEnv = parsed.data.environment.replace(/^[^\w]+/, "").replace(/\s+/g, "-").trim();
      if (cleanEnv) labels.push(cleanEnv);
    }
    if (parsed.data.scope && parsed.data.scope !== "None (Leave empty)") {
      const cleanScope = parsed.data.scope.replace(/^[^\w]+/, "").replace(/\s+/g, "-").trim();
      if (cleanScope) labels.push(cleanScope);
    }

    const fields: Record<string, unknown> = { labels };
    if (parsed.data.issueType?.trim()) {
      fields.issuetype = { name: parsed.data.issueType.trim() };
    }

    const authHeader = `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`;
    await fetch(`${origin}/rest/api/3/issue/${encodeURIComponent(key)}`, {
      method: "PUT",
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      redirect: "error",
      body: JSON.stringify({ fields }),
    });

    if (parsed.data.evidence?.trim()) {
      await attachEvidenceToJira(
        origin,
        key,
        authHeader,
        parsed.data.evidence,
        parsed.data.title || bug.title,
        { skipExistingByCount: true },
      );
    }

    return NextResponse.json({ data: { key, labels, issueType: parsed.data.issueType } });
  } catch {
    return NextResponse.json({ data: null });
  }
}
