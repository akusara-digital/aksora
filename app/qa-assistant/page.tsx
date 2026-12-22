import { PageShell } from "@/components/layout/page-shell";
import { QaAssistantClient } from "@/components/qa-assistant/qa-assistant-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "QA Assistant | Aksora",
  description: "AI mentor for QA tips, test design, edge cases, bug triage, and automation.",
};

export default function QaAssistantPage() {
  return (
    <PageShell
      title="QA Assistant"
      description="Ask tips, test strategies, edge cases, bug triage, and automation questions."
    >
      <QaAssistantClient />
    </PageShell>
  );
}
