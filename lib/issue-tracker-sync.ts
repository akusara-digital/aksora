import { db } from "@/lib/db";
import {
  bugAdf,
  bugPlainText,
  fetchJiraMembers,
  jiraOrigin,
  larkTenantToken,
  mapJiraPriority,
  mapJiraStatusToBugStatus,
  parseConfig,
  secretOf,
  type TicketBug,
  type TrackerKind,
  type TrackerRow,
} from "@/lib/issue-trackers";

function detectKindFromTicket(externalTicket: string): TrackerKind | null {
  const lower = externalTicket.trim().toLowerCase();
  if (lower.includes("github.com/")) return "github";
  if (lower.includes("trello.com/")) return "trello";
  if (lower.includes("larksuite.com/") || lower.includes("feishu.cn/") || /^rec[a-z0-9]+$/i.test(externalTicket.trim())) return "lark";
  if (lower.includes("atlassian.net/") || /^[a-z0-9]+-\d+$/i.test(externalTicket.trim())) return "jira";
  return null;
}

export async function findTrackerForTicket(
  workspaceId: number | null | undefined,
  company: string,
  externalTicket: string,
): Promise<TrackerRow | undefined> {
  const trackers = workspaceId
    ? await db.query<TrackerRow>(
        `SELECT * FROM "IssueTracker" WHERE "workspaceId" = ? AND "enabled" = 1 AND "deletedAt" IS NULL ORDER BY "id" ASC`,
        [workspaceId],
      )
    : await db.query<TrackerRow>(
        `SELECT * FROM "IssueTracker" WHERE "company" = ? AND "enabled" = 1 AND "deletedAt" IS NULL ORDER BY "id" ASC`,
        [company],
      );
  if (trackers.length === 0) return undefined;
  const detected = detectKindFromTicket(externalTicket);
  if (detected) {
    const matched = trackers.find((t) => t.kind === detected);
    if (matched) return matched;
  }
  return trackers.find((t) => t.kind === "jira") || trackers[0];
}

export async function resolveJiraAccountId(tracker: TrackerRow, suggestedDev: string, workspaceId?: number | null): Promise<string | undefined> {
  const target = suggestedDev.trim();
  if (!target) return undefined;
  if (target.length >= 16 && target.includes(":")) return target;

  let memberEmail = "";
  if (workspaceId) {
    const userRow = await db.get<{ email?: string }>(
      `SELECT u."email" FROM "User" u
       LEFT JOIN "WorkspaceMembership" wm ON wm."userId" = u."id" AND wm."workspaceId" = ?
       WHERE u."deletedAt" IS NULL
         AND (wm."workspaceId" = ? OR u."workspaceId" = ? OR u."activeWorkspaceId" = ?)
         AND LOWER(u."name") = LOWER(?)
       LIMIT 1`,
      [workspaceId, workspaceId, workspaceId, workspaceId, target],
    );
    memberEmail = userRow?.email?.trim().toLowerCase() || "";
  }

  const jiraMembers = await fetchJiraMembers(tracker).catch(() => []);
  const normTarget = target.toLowerCase();
  const match = jiraMembers.find((m) => {
    const mEmail = (m.email || "").trim().toLowerCase();
    const mName = (m.displayName || "").trim().toLowerCase();
    return (memberEmail && mEmail === memberEmail) || mName === normTarget || mEmail === normTarget;
  });
  return match?.value;
}

async function transitionJiraStatus(origin: string, key: string, authHeader: string, targetAksoraStatus: string) {
  const curRes = await fetch(`${origin}/rest/api/3/issue/${encodeURIComponent(key)}?fields=status`, {
    headers: { Authorization: authHeader, Accept: "application/json" },
    redirect: "error",
  });
  if (!curRes.ok) return;
  const curJson = (await curRes.json()) as {
    fields?: { status?: { name?: string; statusCategory?: { key?: string } } };
  };
  const currentMapped = mapJiraStatusToBugStatus(
    curJson.fields?.status?.name || "",
    curJson.fields?.status?.statusCategory?.key,
  );
  if (currentMapped === targetAksoraStatus) return;

  const trRes = await fetch(`${origin}/rest/api/3/issue/${encodeURIComponent(key)}/transitions`, {
    headers: { Authorization: authHeader, Accept: "application/json" },
    redirect: "error",
  });
  if (!trRes.ok) return;
  const trJson = (await trRes.json()) as {
    transitions?: Array<{ id: string; name?: string; to?: { name?: string; statusCategory?: { key?: string } } }>;
  };
  const match = (trJson.transitions || []).find((t) => {
    const mapped = mapJiraStatusToBugStatus(t.to?.name || t.name || "", t.to?.statusCategory?.key);
    return mapped === targetAksoraStatus;
  });
  if (!match) return;

  await fetch(`${origin}/rest/api/3/issue/${encodeURIComponent(key)}/transitions`, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    redirect: "error",
    body: JSON.stringify({ transition: { id: match.id } }),
  });
}

/** Best-effort 2-way sync: push Aksora Bug edits/status updates back to the linked external ticket. */
export async function syncBugChangesToTracker(
  bugRow: Record<string, unknown>,
  options?: { statusOnly?: boolean },
): Promise<void> {
  const externalTicket = String(bugRow.externalTicket || "").trim();
  if (!externalTicket) return;

  const workspaceId = typeof bugRow.workspaceId === "number" ? bugRow.workspaceId : null;
  const company = String(bugRow.company || "");
  const tracker = await findTrackerForTicket(workspaceId, company, externalTicket);
  if (!tracker || !tracker.enabled) return;

  const secret = secretOf(tracker);
  const bug: TicketBug = {
    id: Number(bugRow.id),
    publicToken: String(bugRow.publicToken || ""),
    title: String(bugRow.title || "Bug"),
    project: String(bugRow.project || ""),
    module: String(bugRow.module || ""),
    severity: String(bugRow.severity || ""),
    priority: String(bugRow.priority || ""),
    preconditions: String(bugRow.preconditions || ""),
    stepsToReproduce: String(bugRow.stepsToReproduce || ""),
    expectedResult: String(bugRow.expectedResult || ""),
    actualResult: String(bugRow.actualResult || ""),
    evidence: String(bugRow.evidence || ""),
  };
  const targetStatus = String(bugRow.status || "open").trim().toLowerCase();

  try {
    if (tracker.kind === "jira") {
      const cfg = parseConfig(tracker, "jira");
      const origin = await jiraOrigin(cfg.host);
      const authHeader = `Basic ${Buffer.from(`${cfg.email}:${secret}`).toString("base64")}`;
      const match = externalTicket.match(/([A-Z0-9]+-\d+)/i);
      const key = match ? match[1].toUpperCase() : externalTicket;

      if (!options?.statusOnly) {
        const cleanSummary = bug.title
          .replace(/[\r\n]+/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim()
          .slice(0, 250) || "Bug";
        const fields: Record<string, unknown> = {
          summary: cleanSummary,
          priority: { name: mapJiraPriority(bug.priority, bug.severity) },
          description: bugAdf(bug),
        };
        const suggestedDev = String(bugRow.suggestedDev || "").trim();
        if (suggestedDev) {
          const accountId = await resolveJiraAccountId(tracker, suggestedDev, workspaceId);
          if (accountId) fields.assignee = { accountId };
        }

        const putRes = await fetch(`${origin}/rest/api/3/issue/${encodeURIComponent(key)}`, {
          method: "PUT",
          headers: {
            Authorization: authHeader,
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          redirect: "error",
          body: JSON.stringify({ fields }),
        });

        if (!putRes.ok && (fields.assignee || fields.priority)) {
          delete fields.assignee;
          delete fields.priority;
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
        }
      }

      if (targetStatus) {
        await transitionJiraStatus(origin, key, authHeader, targetStatus);
      }
      return;
    }

    if (tracker.kind === "github") {
      const cfg = parseConfig(tracker, "github");
      const issueNum = externalTicket.match(/\/issues\/(\d+)/)?.[1] || externalTicket.replace(/^[^\d]+/, "");
      if (!issueNum) return;
      const body: Record<string, unknown> = {
        state: targetStatus === "closed" || targetStatus === "rejected" ? "closed" : "open",
      };
      if (!options?.statusOnly) {
        body.title = bug.title.trim().slice(0, 250);
        body.body = bugPlainText(bug);
      }
      await fetch(
        `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/issues/${encodeURIComponent(issueNum)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${secret}`,
            Accept: "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "Aksora-QA-Hub",
          },
          body: JSON.stringify(body),
        },
      );
      return;
    }

    if (tracker.kind === "trello") {
      const cfg = parseConfig(tracker, "trello");
      const cardMatch = externalTicket.match(/trello\.com\/c\/([a-zA-Z0-9]+)/i);
      const cardId = cardMatch ? cardMatch[1] : externalTicket;
      const qs = new URLSearchParams({
        key: cfg.apiKey,
        token: secret,
        closed: targetStatus === "closed" || targetStatus === "rejected" ? "true" : "false",
      });
      if (!options?.statusOnly) {
        qs.set("name", bug.title.trim().slice(0, 250));
        qs.set("desc", bugPlainText(bug));
      }
      await fetch(`https://api.trello.com/1/cards/${encodeURIComponent(cardId)}?${qs}`, {
        method: "PUT",
        redirect: "error",
      });
      return;
    }

    if (tracker.kind === "lark") {
      const cfg = parseConfig(tracker, "lark");
      const recMatch = externalTicket.match(/\b(rec[a-zA-Z0-9]+)\b/);
      if (!recMatch) return;
      const token = await larkTenantToken(cfg.appId, secret);
      const fields: Record<string, unknown> = { Status: targetStatus };
      if (!options?.statusOnly) {
        fields.Title = bug.title.trim().slice(0, 250);
        fields.Priority = bug.priority || "P2";
        fields.Severity = bug.severity || "medium";
      }
      await fetch(
        `https://open.larksuite.com/open-apis/bitable/v1/apps/${encodeURIComponent(cfg.baseToken)}/tables/${encodeURIComponent(cfg.tableId)}/records/${encodeURIComponent(recMatch[1])}`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=utf-8",
          },
          body: JSON.stringify({ fields }),
        },
      );
    }
  } catch (err) {
    console.warn("[issue-tracker-sync] Failed to sync Aksora bug changes to external tracker:", err);
  }
}
