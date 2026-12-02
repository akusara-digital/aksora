"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Image as ImageIcon,
  X,
  CircleNotch,
  Lightning,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { isAiConfigured, getActiveAiCredentials, getActiveAiConfig } from "@/lib/ai-keys";
import { AI_PROVIDER_LABELS, type SupportedProvider } from "@/lib/ai-types";
import { AiUnconfiguredModal } from "@/components/shared/ai-unconfigured-modal";
import { toast } from "@/components/ui/toast";
import { humanizeErrorMessage } from "@/lib/error-utils";
import { compressImageToWebp } from "@/lib/image-compress";
import { validateProjectSelection } from "@/lib/project-utils";
import { ProjectRequiredBanner } from "@/components/projects/project-required-banner";
import { AiDraftRestoredBanner } from "@/components/shared/ai-draft-restored-banner";
import {
  saveAiSession,
  getAiSession,
  clearAiSession,
  runAiBackgroundProcess,
  isAiDomainProcessing,
} from "@/lib/ai-session-cache";

export interface TestCaseDraft {
  caseName?: string;
  typeCase?: "Positive" | "Negative";
  priority?: "Critical" | "High" | "Medium" | "Low";
  preCondition?: string;
  testStep?: string;
  expectedResult?: string;
  actualResult?: string;
  subModule?: string;
  deviceType?: string;
  evidence?: string;
  project?: string;
  testSuiteId?: string;
}

export interface AiTestCaseAgentContentProps {
  projectOptions?: Array<{ label: string; value: string }>;
  defaultProject?: string;
  selectedProject?: string;
  selectedSuiteId?: string;
  onSwitchToManual: (draft: TestCaseDraft) => void;
  onDirectSubmit?: (entry: Record<string, unknown>, createAnother?: boolean) => Promise<void> | void;
  onCancel: () => void;
  pending?: boolean;
  onBusyChange?: (busy: boolean) => void;
}

export function AiTestCaseAgentContent({
  projectOptions = [],
  defaultProject = "",
  selectedProject = "",
  selectedSuiteId = "",
  onSwitchToManual,
  onCancel,
  pending = false,
  onBusyChange,
}: AiTestCaseAgentContentProps) {
  const [showUnconfigured, setShowUnconfigured] = useState(false);
  const [loading, setLoading] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState<TestCaseDraft | null>(null);
  const [activeEngine, setActiveEngine] = useState<{ provider: string; model: string }>({
    provider: "",
    model: "",
  });

  const [inputNotes, setInputNotes] = useState("");
  const MAX_IMAGES = 10;
  const [images, setImages] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const effectiveProject = selectedProject || defaultProject;
  const projectValidation = validateProjectSelection(effectiveProject, projectOptions);
  const activeProject = effectiveProject;

  // Sync busy state
  useEffect(() => {
    if (onBusyChange) {
      onBusyChange(loading);
    }
  }, [loading, onBusyChange]);

  useEffect(() => {
    setActiveEngine(getActiveAiConfig());

    const session = getAiSession<TestCaseDraft>("test_case");
    if (session) {
      if (session.inputPrompt) setInputNotes(session.inputPrompt);
      if (session.imageBase64) {
        try {
          const parsed = JSON.parse(session.imageBase64);
          setImages(Array.isArray(parsed) ? parsed.slice(0, MAX_IMAGES) : [session.imageBase64]);
        } catch {
          setImages([session.imageBase64]);
        }
      }
      if (session.status === "processing" || isAiDomainProcessing("test_case")) {
        setLoading(true);
      } else if (session.status === "completed" && session.resultDraft) {
        setRestoredDraft(session.resultDraft);
      }
    }

    const handleCompleted = (e: Event) => {
      const custom = e as CustomEvent<{ domain: string; result: TestCaseDraft }>;
      if (custom.detail?.domain === "test_case" && custom.detail.result) {
        setLoading(false);
        setRestoredDraft(custom.detail.result);
        toast("AI finished structuring in background! Ready to review.", "success");
      }
    };
    window.addEventListener("aksora:ai-session-completed", handleCompleted);
    return () => window.removeEventListener("aksora:ai-session-completed", handleCompleted);
  }, []);

  const handleNotesChange = (val: string) => {
    setInputNotes(val);
    saveAiSession("test_case", { inputPrompt: val, project: activeProject });
  };

  const syncSessionImages = (next: string[]) => {
    saveAiSession("test_case", {
      imageBase64: next.length === 0 ? undefined : next.length === 1 ? next[0] : JSON.stringify(next),
    });
  };

  const handleAttachImages = async (files: File[]) => {
    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) {
      toast(`Maximum ${MAX_IMAGES} images allowed.`, "warning");
      return;
    }
    const accepted = files.slice(0, remaining);
    if (files.length > remaining) {
      toast(`Maximum ${MAX_IMAGES} images allowed. Extra images were skipped.`, "warning");
    }
    try {
      const compressedList = await Promise.all(
        accepted.map((file) => compressImageToWebp(file, { maxDimension: 1280, quality: 0.72 })),
      );
      const next = [...images, ...compressedList.map((c) => c.dataUrl)].slice(0, MAX_IMAGES);
      setImages(next);
      syncSessionImages(next);
      toast(
        compressedList.length === 1 ? "Screenshot attached" : `${compressedList.length} screenshots attached`,
        "success",
      );
    } catch {
      toast("Failed to process screenshot", "error");
    }
  };

  const handleDiscardDraft = () => {
    clearAiSession("test_case");
    setRestoredDraft(null);
    setInputNotes("");
    setImages([]);
    toast("Draft cleared", "info");
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        const file = items[i].getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleAttachImages(pastedFiles);
    }
  };

  const handleProcess = async () => {
    if (!projectValidation.valid) {
      toast(projectValidation.message, "error");
      return;
    }

    if (!inputNotes.trim() && images.length === 0) {
      toast("Please describe what to test or attach a screenshot.", "error");
      textareaRef.current?.focus();
      return;
    }

    if (!isAiConfigured()) {
      setShowUnconfigured(true);
      return;
    }

    setLoading(true);

    try {
      const credentials = getActiveAiCredentials();
      const draft = await runAiBackgroundProcess<TestCaseDraft>({
        domain: "test_case",
        action: "generate_cases",
        payload: {
          story: inputNotes.trim(),
          featureName: activeProject,
          imageBase64: images[0] || undefined,
          images: images.length > 0 ? images : undefined,
          mimeType: "image/webp",
        },
        aiCredentials: credentials,
        transformResponse: (data) => {
          const rawCases = data?.testCases as Array<Record<string, unknown>> | undefined;
          const primaryCase = Array.isArray(rawCases) && rawCases.length > 0 ? rawCases[0] : null;

          const normalizedType: "Positive" | "Negative" =
            String(primaryCase?.category || primaryCase?.typeCase || "").toLowerCase().includes("neg")
              ? "Negative"
              : "Positive";

          const rawPriority = String(primaryCase?.priority || "").toLowerCase();
          const normalizedPriority: "Critical" | "High" | "Medium" | "Low" =
            rawPriority.includes("crit") || rawPriority === "p0"
              ? "Critical"
              : rawPriority.includes("high") || rawPriority === "p1"
              ? "High"
              : rawPriority.includes("low") || rawPriority === "p3"
              ? "Low"
              : "Medium";

          return {
            caseName: String(primaryCase?.caseName || "").trim() || inputNotes.trim().slice(0, 90),
            typeCase: normalizedType,
            priority: normalizedPriority,
            preCondition: String(primaryCase?.preCondition || "").trim() || "Browser on landing page in standard session",
            testStep: String(primaryCase?.testStep || "").trim() || inputNotes.trim(),
            expectedResult: String(primaryCase?.expectedResult || "").trim() || "System behaves as expected according to specifications",
            actualResult: "",
            subModule: activeProject,
            deviceType: "Desktop Web",
            evidence: images.length > 1 ? JSON.stringify(images) : images[0] || "",
            project: activeProject,
            testSuiteId: selectedSuiteId,
          };
        },
      });

      toast("Test case structured. Review and tweak before saving.", "success");
      onSwitchToManual(draft);
    } catch (err) {
      toast(humanizeErrorMessage(err, "Failed to structure test case"), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (!loading && !pending) {
          void handleProcess();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  return (
    <div className="flex flex-col justify-between min-h-[480px] sm:min-h-[510px] p-4 sm:p-5 text-xs text-slate-800">
      <div className="flex flex-col gap-3">
        {/* Project Validation Banner */}
        <ProjectRequiredBanner
          hasProjects={Boolean(projectOptions && projectOptions.length > 0)}
          selectedProject={effectiveProject}
        />

        {/* AI Draft Restored Banner */}
        {restoredDraft && (
          <AiDraftRestoredBanner
            hasDraft={Boolean(restoredDraft)}
            draftTitle={restoredDraft.caseName}
            onReview={() => onSwitchToManual(restoredDraft)}
            onDiscard={handleDiscardDraft}
          />
        )}

        {/* Central Input Card Container */}
        <div className="flex flex-col rounded-none border border-slate-200 bg-white p-3.5 sm:p-4 shadow-2xs transition-all hover:border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15">
          {/* Screenshot Attachment Preview */}
          {images.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {images.map((src, idx) => (
                <div key={`${idx}-${src.slice(0, 24)}`} className="relative inline-block rounded-none border border-slate-200 bg-slate-50 p-1">
                  <img
                    src={src}
                    alt={`Screenshot attachment ${idx + 1}`}
                    className="h-20 w-auto rounded-none object-contain border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = images.filter((_, i) => i !== idx);
                      setImages(next);
                      syncSessionImages(next);
                    }}
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-white shadow-xs hover:bg-rose-600 transition cursor-pointer"
                    title="Remove screenshot"
                  >
                    <X size={10} weight="bold" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Big Textarea */}
          <textarea
            ref={textareaRef}
            value={inputNotes}
            onChange={(e) => handleNotesChange(e.target.value)}
            onPaste={handlePaste}
            rows={10}
            placeholder="Describe what you want to test, paste acceptance criteria, user story, API schema, or press Ctrl+V to drop a UI screenshot..."
            className="w-full min-h-[220px] rounded-none text-xs font-medium text-slate-800 placeholder:text-slate-400 outline-none resize-y leading-relaxed"
            disabled={loading || pending}
          />

          {/* Inner Action Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            {/* Left Action Buttons */}
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length > 0) void handleAttachImages(files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={images.length >= MAX_IMAGES}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ImageIcon size={13} weight="bold" className="text-slate-500" />
                <span>{images.length >= MAX_IMAGES ? `Max ${MAX_IMAGES}/${MAX_IMAGES}` : "Attach Screenshot"}</span>
              </button>
            </div>

            {/* Right: Active AI Engine & Workspace Memory */}
            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                Memory Active
              </span>
              <span className="flex items-center gap-1">
                <span
                  className={cn(
                    "inline-block h-1.5 w-1.5 rounded-full",
                    activeEngine.provider ? "bg-emerald-500" : "bg-amber-400"
                  )}
                />
                <span>
                  AI Engine:{" "}
                  {activeEngine.provider ? (
                    <Link
                      href="/settings/ai"
                      onClick={() => onCancel?.()}
                      className="font-semibold text-slate-700 hover:text-blue-600 hover:underline inline-flex items-center gap-1 transition"
                      title="Configure AI model in Settings"
                    >
                      {`${AI_PROVIDER_LABELS[activeEngine.provider as SupportedProvider]?.label || activeEngine.provider}${
                        activeEngine.model ? ` (${activeEngine.model})` : ""
                      }`}
                    </Link>
                  ) : (
                    <Link
                      href="/settings/ai"
                      onClick={() => onCancel?.()}
                      className="font-semibold text-amber-600 hover:text-amber-700 hover:underline inline-flex items-center gap-1 transition"
                      title="Configure AI model in Settings"
                    >
                      Not configured (Settings)
                    </Link>
                  )}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Controls */}
      <div className="mt-2 flex items-center justify-end gap-2 border-t border-slate-200 pt-3.5">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading || pending}
          className="rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="button"
          onClick={() => void handleProcess()}
          disabled={loading || pending}
          title={!projectValidation.valid ? projectValidation.message : undefined}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-50",
            !projectValidation.valid
              ? "bg-slate-400 hover:bg-slate-500"
              : "bg-blue-600 hover:bg-blue-700"
          )}
        >
          {loading ? (
            <CircleNotch size={13} className="animate-spin text-white" />
          ) : (
            <Lightning size={13} weight="bold" />
          )}
          <span>Structure & Review</span>
        </button>
      </div>

      <AiUnconfiguredModal
        isOpen={showUnconfigured}
        onClose={() => setShowUnconfigured(false)}
        featureName="AI Test Case Agent"
      />
    </div>
  );
}
