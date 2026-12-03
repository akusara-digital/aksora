"use client";

import { useState } from "react";
import { Sparkle } from "@phosphor-icons/react";
import { ModalShell } from "@/components/ui/modal-shell";
import { toast } from "@/components/ui/toast";
import { isAiConfigured, getActiveAiCredentials } from "@/lib/ai-keys";
import { AiUnconfiguredModal } from "@/components/shared/ai-unconfigured-modal";

type Answer = { answer: string; suggestedModule: string | null };

// Opened from the command palette. The server builds workspace context itself (scoped), so the client only sends the question.
export function AskCopilotPanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [showUnconfigured, setShowUnconfigured] = useState(false);

  const ask = async () => {
    const q = question.trim();
    if (!q) return;
    if (!isAiConfigured()) {
      setShowUnconfigured(true);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/ai/qa-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "qa_copilot_query", payload: { query: q }, ai: getActiveAiCredentials() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Copilot request failed");
      setAnswer({ answer: String(json.data?.answer || ""), suggestedModule: json.data?.suggestedModule ?? null });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Copilot request failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <ModalShell isOpen={isOpen} onClose={onClose} title="Ask QA Copilot" description="Answers use bugs and tasks in your workspace. Check important numbers in the module." maxWidth="lg">
        <div className="space-y-3 text-xs">
          <div className="flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") ask(); }}
              placeholder="e.g. Which critical bugs are still open?"
              className="h-9 flex-1 border border-slate-200 bg-white px-3 text-xs outline-none focus:border-blue-500"
            />
            <button type="button" onClick={ask} disabled={loading || !question.trim()} className="inline-flex h-9 items-center gap-1.5 bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
              <Sparkle size={14} weight="bold" className={loading ? "animate-spin" : undefined} />
              {loading ? "Thinking..." : "Ask"}
            </button>
          </div>
          {answer && (
            <div className="space-y-2 border border-slate-200 bg-slate-50 p-3">
              <p className="whitespace-pre-wrap text-slate-800">{answer.answer}</p>
              {answer.suggestedModule && <p className="text-[11px] text-slate-500">Check in: {answer.suggestedModule}</p>}
            </div>
          )}
        </div>
      </ModalShell>
      <AiUnconfiguredModal isOpen={showUnconfigured} onClose={() => setShowUnconfigured(false)} featureName="AI QA Copilot" />
    </>
  );
}
