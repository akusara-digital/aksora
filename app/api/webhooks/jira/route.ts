import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/data-helpers";
import { invalidateDashboardCache } from "@/lib/data/data-dashboard-stats";
import {
  mapJiraPriorityToAksora,
  mapJiraStatusToBugStatus,
  resolveJiraAssigneeToSuggestedDev,
} from "@/lib/issue-trackers";

export const dynamic = "force-dynamic";

const webhookSchema = z.object({
  webhookEvent: z.string().optional(),
  issue: z.object({
    key: z.string().min(2),
    fields: z
      .object({
        summary: z.string().optional(),
        status: z
          .object({
            name: z.string().optional(),
            statusCategory: z.object({ key: z.string().optional() }).optional(),
          })
          .optional(),
        priority: z.object({ name: z.string().optional() }).optional(),
        assignee: z
          .object({
            displayName: z.string().optional(),
            emailAddress: z.string().optional(),
          })
          .nullable()
          .optional(),
      })
      .optional(),
  }),
});

export async function POST(request: Request) {
  const configuredSecret = process.env.JIRA_WEBHOOK_SECRET?.trim();
  if (configuredSecret) {
    const { searchParams } = new URL(request.url);
    const provided =
      request.headers.get("x-aksora-webhook-secret")?.trim() ||
      searchParams.get("secret")?.trim() ||
      "";
    if (provided !== configuredSecret) {
      return NextResponse.json({ error: "Invalid webhook secret." }, { status: 401 });
    }
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = webhookSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid Jira webhook payload." }, { status: 400 });
  }

  const issueKey = parsed.data.issue.key.trim().toUpperCase();
  const fields = parsed.data.issue.fields;
  if (!fields) {
    return NextResponse.json({ ok: true, updated: 0 });
  }

  const bugs = await db.query<{
    id: number;
    company: string;
    workspaceId: number | null;
    publicToken: string;
    title: string;
    status: string;
    priority: string | null;
    suggestedDev: string | null;
  }>(
    `SELECT "id", "company", "workspaceId", "publicToken", "title", "status", "priority", "suggestedDev"
     FROM "Bug"
     WHERE "deletedAt" IS NULL
       AND ("externalTicket" = ? OR "externalTicket" LIKE ?)`,
    [issueKey, `%/browse/${issueKey}%`],
  );

  if (bugs.length === 0) {
    return NextResponse.json({ ok: true, updated: 0 });
  }

  let updated = 0;
  for (const bug of bugs) {
    const newStatus = fields.status?.name
      ? mapJiraStatusToBugStatus(fields.status.name, fields.status.statusCategory?.key)
      : bug.status;
    const newTitle = fields.summary?.trim() || bug.title;
    const newPriority = mapJiraPriorityToAksora(fields.priority?.name) || bug.priority || "P2";

    let newSuggestedDev = (bug.suggestedDev || "").trim();
    if (fields.assignee) {
      const resolved = await resolveJiraAssigneeToSuggestedDev(
        bug.workspaceId,
        bug.company,
        fields.assignee.displayName,
        fields.assignee.emailAddress,
      );
      if (resolved) newSuggestedDev = resolved;
    }

    const changed =
      newStatus !== bug.status ||
      newTitle !== bug.title ||
      newPriority !== (bug.priority || "") ||
      newSuggestedDev !== (bug.suggestedDev || "").trim();

    if (!changed) continue;

    await db.run(
      `UPDATE "Bug"
       SET "status" = ?, "title" = ?, "priority" = ?, "suggestedDev" = ?, "updatedAt" = CURRENT_TIMESTAMP
       WHERE "id" = ?`,
      [newStatus, newTitle, newPriority, newSuggestedDev, bug.id],
    );
    await logActivity(
      bug.company,
      "Bug",
      String(bug.id),
      "Webhook synced",
      `Synced real-time Jira update from ${issueKey}`,
      "Jira Webhook",
      bug.publicToken,
      bug.workspaceId,
    );
    invalidateDashboardCache(bug.company);
    updated++;
  }

  return NextResponse.json({ ok: true, key: issueKey, updated });
}
