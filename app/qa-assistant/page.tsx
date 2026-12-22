import { PageShell } from "@/components/layout/page-shell";
import { QaAssistantClient } from "@/components/qa-assistant/qa-assistant-client";
import { getCurrentUser } from "@/lib/auth";
import { getAccessScope } from "@/lib/data-helpers";
import { db } from "@/lib/db";
import type { QaChatThread } from "@/components/qa-assistant/qa-chat-types";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "QA Assistant | Aksora",
  description: "Candid QA engineering discussion partner for test strategy, edge cases, bug triage, and automation.",
};

export default async function QaAssistantPage() {
  let initialThreads: QaChatThread[] = [];
  const user = await getCurrentUser();
  if (user) {
    const scope = getAccessScope(user);
    const wsId = scope.workspaceId ?? null;
    try {
      const rows = await db.query<{
        id: number;
        title: string;
        createdAt: string;
        updatedAt: string;
      }>(
        wsId
          ? `SELECT "id", "title", "createdAt", "updatedAt"
             FROM "QaChatThread"
             WHERE "deletedAt" IS NULL AND "userId" = CAST(? AS INTEGER) AND "workspaceId" = CAST(? AS INTEGER)
             ORDER BY "updatedAt" DESC, "id" DESC
             LIMIT 50`
          : `SELECT "id", "title", "createdAt", "updatedAt"
             FROM "QaChatThread"
             WHERE "deletedAt" IS NULL AND "userId" = CAST(? AS INTEGER) AND "company" = ?
             ORDER BY "updatedAt" DESC, "id" DESC
             LIMIT 50`,
        wsId ? [user.id, wsId] : [user.id, scope.company],
      );
      initialThreads = JSON.parse(JSON.stringify(rows));
    } catch {
      initialThreads = [];
    }
  }

  return (
    <PageShell
      title="QA Assistant"
      description="Discuss QA strategy, test design, edge cases, bug triage, and automation — grounded in facts."
    >
      <QaAssistantClient initialThreads={initialThreads} />
    </PageShell>
  );
}
