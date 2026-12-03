"use client";

import { useEffect, useState } from "react";
import { Sparkle, Copy, Check } from "@phosphor-icons/react";
import { ModalShell } from "@/components/ui/modal-shell";
import { toast } from "@/components/ui/toast";
import { isAiConfigured, getActiveAiCredentials } from "@/lib/ai-keys";
import { AiUnconfiguredModal } from "@/components/shared/ai-unconfigured-modal";
import { cn } from "@/lib/utils";

type RootCause = {
  hypothesis: string;
  suspectedFiles: string[];
  reproTip: string;
  suggestedFix: string;
};

type Props = {
  bug: { id: number; title: string; stepsToReproduce?: string; actualResult?: string; project?: string; status?: string };
};

type SuiteOption = { id: number | string; title: string };

async function callQaAgent(action: string, payload: Record<string, unknown>) {
  const res = await fetch("/api/ai/qa-agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, payload, ai: getActiveAiCredentials() }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "AI request failed");
  return json.data;
}

// Two AI actions on a bug detail: root-cause hint (any status) and regression case (closed bugs only).
export function AiBugActions({ bug }: Props) {
  const [loading, setLoading] = useState<"root" | "case" | null>(null);
  const [showUnconfigured, setShowUnconfigured] = useState(false);
  const [rootCause, setRootCause] = useState<RootCause | null>(null);
  const [testCase, setTestCase] = useState<Record<string, string> | null>(null);
  const [suites, setSuites] = useState<SuiteOption[]>([]);
  const [suiteId, setSuiteId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (testCase && suites.length === 0) {
      fetch("/api/test-cases/scenarios")
        .then((r) => r.json())
        .then((data: SuiteOption[]) => {
          if (Array.isArray(data)) {
            setSuites(data);
            if (data[0]?.id) setSuiteId(String(data[0].id));
          }
        })
        .catch(() => {});
    }
  }, [testCase, suites.length]);

  const guard = () => {
    if (!isAiConfigured()) {
      setShowUnconfigured(true);
      return false;
    }
    return true;
  };

  const handleRootCause = async () => {
    if (!guard()) return;
    setLoading("root");
    try {
      const data = await callQaAgent("analyze_root_cause", {
        title: bug.title,
        steps: bug.stepsToReproduce || "",
        actualResult: bug.actualResult || "",
        project: bug.project || "",
      });
      setRootCause(data as RootCause);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Root cause analysis failed", "error");
    } finally {
      setLoading(null);
    }
  };

  const handleRegressionCase = async () => {
    if (!guard()) return;
    setLoading("case");
    try {
      const data = await callQaAgent("bug_to_case", {
        bugTitle: bug.title,
        actualResult: bug.actualResult || "",
        expectedResult: "",
        fixSummary: "",
      });
      setTestCase(data.testCase as Record<string, string>);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Regression case generation failed", "error");
    } finally {
      setLoading(null);
    }
  };

  const handleSaveCase = async () => {
    if (!testCase || !suiteId) {
      toast("Select a target test suite first", "warning");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/items/test-cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testSuiteId: suiteId,
          tcId: `TC-REG-${bug.id}`,
          caseName: testCase.caseName,
          typeCase: "Regression",
          priority: "High",
          status: "Pending",
          preCondition: testCase.preCondition,
          testStep: testCase.testStep,
          expectedResult: testCase.expectedResult,
        }),
      });
      if (!res.ok) throw new Error("Failed to save regression case");
      toast("Regression test case saved to suite", "success");
      setTestCase(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save", "error");
    } finally {
      setSaving(false);
    }
  };

  const copyHypothesis = async () => {
    if (!rootCause) return;
    const text = [rootCause.hypothesis, rootCause.suspectedFiles.join(", "), rootCause.reproTip, rootCause.suggestedFix].join("\n\n");
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const isClosed = bug.status === "closed";

  return (
    <>
      <button
        type="button"
        onClick={handleRootCause}
        disabled={loading !== null}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/80 px-3 text-xs font-bold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
      >
        <Sparkle size={13} weight="bold" className={cn(loading === "root" && "animate-spin")} />
        {loading === "root" ? "Analyzing..." : "Analyze root cause"}
      </button>

      {isClosed && (
        <button
          type="button"
          onClick={handleRegressionCase}
          disabled={loading !== null}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
        >
          <Sparkle size={13} weight="bold" className={cn(loading === "case" && "animate-spin")} />
          {loading === "case" ? "Creating..." : "Create regression case"}
        </button>
      )}

      <ModalShell
        isOpen={rootCause !== null}
        onClose={() => setRootCause(null)}
        title="Root cause hypothesis"
        description="AI hypothesis to speed up debugging. Verify against the code before acting."
        maxWidth="xl"
        footer={
          <div className="flex w-full justify-end gap-2">
            <button type="button" onClick={copyHypothesis} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50">
              {copied ? <Check size={14} weight="bold" /> : <Copy size={14} weight="bold" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" onClick={() => setRootCause(null)} className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800">
              Close
            </button>
          </div>
        }
      >
        {rootCause && (
          <div className="space-y-3 text-xs text-slate-800">
            <section>
              <p className="font-bold uppercase tracking-wider text-slate-500">Hypothesis</p>
              <p className="mt-1 whitespace-pre-wrap">{rootCause.hypothesis}</p>
            </section>
            {rootCause.suspectedFiles.length > 0 && (
              <section>
                <p className="font-bold uppercase tracking-wider text-slate-500">Suspected files</p>
                <ul className="mt-1 list-disc pl-5 font-mono text-[11px]">
                  {rootCause.suspectedFiles.map((f) => <li key={f}>{f}</li>)}
                </ul>
              </section>
            )}
            <section>
              <p className="font-bold uppercase tracking-wider text-slate-500">Reproduce tip</p>
              <p className="mt-1 whitespace-pre-wrap">{rootCause.reproTip}</p>
            </section>
            <section>
              <p className="font-bold uppercase tracking-wider text-slate-500">Suggested fix</p>
              <p className="mt-1 whitespace-pre-wrap">{rootCause.suggestedFix}</p>
            </section>
          </div>
        )}
      </ModalShell>

      <ModalShell
        isOpen={testCase !== null}
        onClose={() => setTestCase(null)}
        title="Regression test case"
        description="Review the draft, then save it to a test suite."
        maxWidth="xl"
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <select
              value={suiteId}
              onChange={(e) => setSuiteId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs"
            >
              {suites.map((s) => <option key={s.id} value={String(s.id)}>{s.title}</option>)}
            </select>
            <div className="flex gap-2">
              <button type="button" onClick={() => setTestCase(null)} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50">
                Discard
              </button>
              <button type="button" onClick={handleSaveCase} disabled={saving || suites.length === 0} className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                {saving ? "Saving..." : "Save to suite"}
              </button>
            </div>
          </div>
        }
      >
        {testCase && (
          <div className="space-y-3 text-xs text-slate-800">
            <p className="font-bold">{testCase.caseName}</p>
            <p className="whitespace-pre-wrap"><span className="font-bold">Pre-condition: </span>{testCase.preCondition}</p>
            <p className="whitespace-pre-wrap"><span className="font-bold">Steps: </span>{testCase.testStep}</p>
            <p className="whitespace-pre-wrap"><span className="font-bold">Expected: </span>{testCase.expectedResult}</p>
            {suites.length === 0 && <p className="text-rose-600">No test suite yet. Create a suite first.</p>}
          </div>
        )}
      </ModalShell>

      <AiUnconfiguredModal isOpen={showUnconfigured} onClose={() => setShowUnconfigured(false)} featureName="AI Bug Actions" />
    </>
  );
}
