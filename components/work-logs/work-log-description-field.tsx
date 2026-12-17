"use client";

import { useRef, useState } from "react";
import { Sparkle } from "@phosphor-icons/react";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { AiUnconfiguredModal } from "@/components/shared/ai-unconfigured-modal";
import { toast } from "@/components/ui/toast";
import { getActiveAiCredentials, isAiConfigured } from "@/lib/ai-keys";
import { cn } from "@/lib/utils";

interface WorkLogDescriptionFieldProps {
  name: string;
  initialValue: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: boolean;
  rows?: number;
}

export function WorkLogDescriptionField({
  name,
  initialValue,
  placeholder,
  required,
  disabled,
  error,
  rows = 3,
}: WorkLogDescriptionFieldProps) {
  const [prevInitial, setPrevInitial] = useState(initialValue);
  const [text, setText] = useState(initialValue);
  const [polishing, setPolishing] = useState(false);
  const [showUnconfigured, setShowUnconfigured] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  if (initialValue !== prevInitial) {
    setPrevInitial(initialValue);
    setText(initialValue);
  }

  const handlePolish = async () => {
    if (polishing || disabled) return;

    if (!isAiConfigured()) {
      setShowUnconfigured(true);
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      toast("Enter a brief description first to polish with AI.", "warning");
      textareaRef.current?.focus();
      return;
    }

    setPolishing(true);
    try {
      const form = textareaRef.current?.closest("form");
      const categoryEl = form?.elements.namedItem("category") as HTMLInputElement | HTMLSelectElement | null;
      const projectEl = form?.elements.namedItem("project") as HTMLInputElement | HTMLSelectElement | null;

      const res = await fetch("/api/ai/polish-work-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          category: categoryEl?.value || undefined,
          project: projectEl?.value || undefined,
          ai: getActiveAiCredentials(),
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data?.text) {
        throw new Error(json?.error || "Failed to polish description with AI");
      }

      const polished = String(json.data.text);
      const el = textareaRef.current;
      if (el && typeof document.execCommand === "function") {
        el.readOnly = false;
        el.focus();
        el.setSelectionRange(0, el.value.length);
        document.execCommand("insertText", false, polished);
      }
      setText(polished);
      toast("Description polished with AI (Ctrl+Z to undo)", "success");
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Failed to polish description with AI",
        "error",
      );
    } finally {
      setPolishing(false);
    }
  };

  return (
    <>
      <div className="relative flex-1 flex flex-col">
        <AutoResizeTextarea
          ref={textareaRef}
          name={name}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={rows}
          minHeight={104}
          maxHeight={280}
          required={required}
          disabled={disabled}
          readOnly={polishing}
          placeholder={placeholder ?? "What did you work on?"}
          error={error}
          className={cn("w-full flex-1 pb-10", polishing && "opacity-70")}
        />
        {!disabled && (
          <button
            type="button"
            onClick={handlePolish}
            disabled={polishing}
            title="Polish description with AI to sound clear and professional"
            aria-label={polishing ? "Polishing description with AI" : "Polish description with AI"}
            className={cn(
              "absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
              "border-blue-200 bg-blue-50/95 text-blue-700 hover:border-blue-300 hover:bg-blue-100",
              "dark:border-blue-900/60 dark:bg-blue-950/80 dark:text-blue-300 dark:hover:bg-blue-900/70",
            )}
          >
            <Sparkle size={13} weight="bold" className={cn(polishing && "animate-spin")} />
            <span>{polishing ? "Polishing..." : "AI Polish"}</span>
          </button>
        )}
      </div>

      <AiUnconfiguredModal
        isOpen={showUnconfigured}
        onClose={() => setShowUnconfigured(false)}
        featureName="AI Work Log Polish"
      />
    </>
  );
}
