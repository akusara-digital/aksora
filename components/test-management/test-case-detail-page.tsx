"use client";

import React, { useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlayCircle } from "@phosphor-icons/react";
import { PageShell } from "@/components/layout/page-shell";
import { toast } from "@/components/ui/toast";
import { TestCaseDetailEditor, type TestCaseRow } from "@/components/test-management/test-case-detail-editor";
import { AiGenerateCasesButton } from "@/components/test-management/ai-generate-cases-button";
import { AiSmokeSuiteButton } from "@/components/test-management/ai-smoke-suite-button";
import { AiFlakyDetectorButton } from "@/components/test-management/ai-flaky-detector-button";
import { useTranslation } from "@/hooks/use-translation";
import { interpolate } from "@/lib/i18n/interpolate";

export function TestCaseDetailPage({
  scenario,
  rows,
  suiteLabel,
  suiteToken,
  plan,
}: {
  scenario: Record<string, unknown>;
  rows: Array<Record<string, string | number>>;
  suiteLabel: string;
  suiteToken: string;
  plan: { title?: string; publicToken?: string } | null;
}) {
  const router = useRouter();
  const { dict } = useTranslation();
  const t = dict.testManagement.detailPage;
  const [isPending, startTransition] = useTransition();
  const suiteId = String(scenario.id ?? "");
  void suiteToken;

  const crumbs: { label: string; href?: string }[] = [
    { label: "Test Management", href: "/test-cases" },
    { label: "Cases & Suites", href: "/test-cases" },
    { label: suiteLabel || t.defaultTitle },
  ];

  async function handleSubmitExecution() {
    if (rows.length === 0 || isPending) return;

    const total = rows.length;
    const p = rows.filter(c => String(c.status) === "Passed" || String(c.status) === "Success").length;
    const f = rows.filter(c => String(c.status) === "Failed").length;
    const b = rows.filter(c => String(c.status) === "Blocked").length;

    let resVal = "Pending";
    if (f > 0) resVal = "failed";
    else if (b > 0) resVal = "blocked";
    else if (p === total && total > 0) resVal = "passed";
    else if (p > 0) resVal = "partial";

    startTransition(async () => {
      const fd = new FormData();
      fd.append("date", new Date().toISOString().split("T")[0]);
      fd.append("project", suiteLabel.split(" ")[0] || "Test Plans");
      fd.append("sprint", "Active");
      fd.append("tester", "QA Specialist");
      fd.append("scope", suiteLabel);
      fd.append("totalCases", String(total));
      fd.append("passed", String(p));
      fd.append("failed", String(f));
      fd.append("blocked", String(b));
      fd.append("result", resVal);
      fd.append("notes", `Automated submission from execution group ${suiteLabel}`);

      try {
        const res = await fetch("/api/items/test-sessions", { method: "POST", body: fd });
        if (res.ok) {
          toast(t.submitSuccess, "success");
          router.push("/test-execution");
        } else {
          toast(t.submitFailed, "error");
        }
      } catch {
        toast(t.submitError, "error");
      }
    });
  }

  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      <AiGenerateCasesButton
        suiteId={suiteId}
        suiteLabel={suiteLabel}
        existingCases={rows as unknown as Array<{ id: number; tcId?: string; caseName: string }>}
      />
      <AiSmokeSuiteButton
        suiteId={suiteId}
        suiteTitle={suiteLabel}
        availableCases={rows as unknown as Array<{ id: number; tcId?: string; caseName: string; typeCase?: string }>}
      />
      <AiFlakyDetectorButton suiteId={suiteId} />
      <button
        onClick={handleSubmitExecution}
        disabled={isPending || rows.length === 0}
        className="flex h-10 items-center gap-2 bg-blue-600 px-4 text-xs font-bold text-white transition hover:bg-blue-700 disabled:opacity-50"
      >
        <PlayCircle size={18} weight="bold" />
        {t.submitSessions}
      </button>
    </div>
  );

  return (
      <PageShell
        title={suiteLabel || t.defaultTitle}
        description={plan?.title
          ? interpolate(t.descriptionWithPlan, { planTitle: plan.title })
          : t.descriptionDefault}
        crumbs={crumbs}
        actions={actions}
      >
      <TestCaseDetailEditor
        suiteId={suiteId}
        suiteTitle={suiteLabel || t.defaultTitle}
        initialCases={rows as unknown as TestCaseRow[]}
      />
    </PageShell>
  );
}


