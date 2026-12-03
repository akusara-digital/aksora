"use client";

import { useState } from "react";
import { Sparkle } from "@phosphor-icons/react";
import { isAiConfigured, getActiveAiCredentials } from "@/lib/ai-keys";
import { AiUnconfiguredModal } from "@/components/shared/ai-unconfigured-modal";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export type EnhanceFormValues = {
  title: string;
  stepsToReproduce: string;
  expectedResult: string;
  actualResult: string;
  severity: string;
  suggestedDev: string;
  workType: string;
};

type Option = { label: string; value: string };

interface AiEnhanceBugButtonProps {
  className?: string;
  getValues: () => EnhanceFormValues;
  devOptions?: Option[];
  workTypeOptions?: Option[];
  onApply: (patch: Partial<EnhanceFormValues>) => void;
  onFormChange?: () => void;
}

// Server enum is low|medium|high|critical; AI uses Critical/Major/Minor/Low.
const SEVERITY_FROM_AI: Record<string, string> = { critical: "critical", major: "high", minor: "medium", low: "low" };

// Uncontrolled inputs (form module) need native setter + events for React to pick up the change.
export function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const own = Object.getOwnPropertyDescriptor(element, "value")?.set;
  const proto = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")?.set;
  if (proto && own !== proto) proto.call(element, value);
  else if (own) own.call(element, value);
  else element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

// Only apply AI values that match an existing option; the field stays as the user left it otherwise.
function pickOption(opts: Option[], raw: unknown): string | undefined {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return undefined;
  return opts.find((o) => o.value.toLowerCase() === s || o.label.toLowerCase() === s)?.value;
}

export function AiEnhanceBugButton({
  className,
  getValues,
  devOptions = [],
  workTypeOptions = [],
  onApply,
  onFormChange,
}: AiEnhanceBugButtonProps) {
  const [loading, setLoading] = useState(false);
  const [showUnconfigured, setShowUnconfigured] = useState(false);

  const handleEnhance = async () => {
    if (!isAiConfigured()) {
      setShowUnconfigured(true);
      return;
    }

    const values = getValues();
    const title = values.title.trim();
    const steps = values.stepsToReproduce.trim();
    const actual = values.actualResult.trim();
    const combinedText = [steps, actual].filter(Boolean).join("\n\n");

    if (!title && !combinedText) {
      toast("Please enter a rough title or steps first for the AI to enhance", "warning");
      return;
    }

    setLoading(true);
    try {
      const credentials = getActiveAiCredentials();
      const res = await fetch("/api/ai/qa-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enhance_bug",
          payload: { title, rawText: combinedText || title },
          ai: credentials,
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Enhancement failed");

      const enhanced = json.data?.enhanced;
      if (!enhanced) throw new Error("AI returned empty enhanced data");

      const patch: Partial<EnhanceFormValues> = {};
      if (enhanced.title) patch.title = String(enhanced.title);
      if (enhanced.stepsToReproduce) patch.stepsToReproduce = String(enhanced.stepsToReproduce);
      if (enhanced.expectedResult) patch.expectedResult = String(enhanced.expectedResult);
      if (enhanced.actualResult) {
        patch.actualResult = enhanced.suspectedCause
          ? `${enhanced.actualResult}\n\n[Suspected Cause]: ${enhanced.suspectedCause}`
          : String(enhanced.actualResult);
      }

      const severity = SEVERITY_FROM_AI[String(enhanced.suggestedSeverity ?? "").trim().toLowerCase()];
      if (severity) patch.severity = severity;

      const dev = pickOption(devOptions, enhanced.suggestedDev);
      if (dev && !values.suggestedDev) patch.suggestedDev = dev;

      const workType = pickOption(workTypeOptions, enhanced.workType);
      if (workType && !values.workType) patch.workType = workType;

      onApply(patch);
      onFormChange?.();
      toast("Bug report standardized by AI!", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "AI Enhancement failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleEnhance}
        disabled={loading}
        title="Auto-standardize bug title, steps to reproduce, expected/actual, severity, dev and work type"
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/80 px-3.5 text-xs font-bold text-blue-700 transition hover:bg-blue-100 hover:border-blue-300 shadow-xs disabled:opacity-50",
          className
        )}
      >
        <Sparkle size={14} weight="bold" className={cn("text-blue-600", loading && "animate-spin")} />
        {loading ? "Enhancing..." : "AI Enhance Report"}
      </button>

      <AiUnconfiguredModal
        isOpen={showUnconfigured}
        onClose={() => setShowUnconfigured(false)}
        featureName="AI Bug Report Enhancer"
      />
    </>
  );
}
