"use client";

import { useState, useRef, useEffect } from "react";
import { AiEngineControls } from "@/components/shared/ai-engine-controls";
import { MediaLightbox } from "@/components/shared/media-lightbox";
import {
  Image as ImageIcon,
  X,
  CircleNotch,
  Robot,
} from "@phosphor-icons/react";
import { cn, mergeEvidenceValue } from "@/lib/utils";
import { isAiConfigured, getActiveAiCredentials } from "@/lib/ai-keys";

import { AiUnconfiguredModal } from "@/components/shared/ai-unconfigured-modal";
import { toast } from "@/components/ui/toast";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { humanizeErrorMessage } from "@/lib/error-utils";
import { compressImageToWebp, uploadCompressedDataUrl } from "@/lib/image-compress";
import { validateProjectSelection } from "@/lib/project-utils";
import { ProjectRequiredBanner } from "@/components/projects/project-required-banner";

import {
  saveAiSession,
  getAiSession,
  runAiBackgroundProcess,
  isAiDomainProcessing,
} from "@/lib/ai-session-cache";
import { formatJiraScopeHints } from "@/lib/form-draft-cache";
import type { IssueAgentTicketDraft } from "@/lib/ai-issue-agent";

export interface AiIssueAgentContentProps {
  projectOptions?: Array<{ label: string; value: string }>;
  defaultProject?: string;
  selectedProject?: string;
  onSwitchToManual: (draft: IssueAgentTicketDraft) => void;
  onDirectSubmit?: (entry: Record<string, unknown>, createAnother?: boolean) => Promise<void> | void;
  onCancel: () => void;
  pending?: boolean;
  onBusyChange?: (busy: boolean) => void;
}

export function AiIssueAgentContent({
  projectOptions = [],
  defaultProject = "",
  selectedProject = "",
  onSwitchToManual,
  onDirectSubmit: _onDirectSubmit,
  onCancel,
  pending = false,
  onBusyChange,
}: AiIssueAgentContentProps) {
  const [showUnconfigured, setShowUnconfigured] = useState(false);
  const [loading, setLoading] = useState(false);
  const [_restoredDraft, setRestoredDraft] = useState<IssueAgentTicketDraft | null>(null);

  // Prompt & Options
  const [inputNotes, setInputNotes] = useState("");
  const [preset, setPreset] = useState<"standard" | "compact" | "technical">("compact");
const MAX_IMAGES = 10;
  const [images, setImages] = useState<string[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const effectiveProject = selectedProject || defaultProject;
  const projectValidation = validateProjectSelection(effectiveProject, projectOptions);
  const activeProject = effectiveProject;
  const isLocalSubmittingRef = useRef(false);

  // Sync busy state
  useEffect(() => {
    if (onBusyChange) {
      onBusyChange(loading);
    }
  }, [loading, onBusyChange]);

  // Read active AI config and restored session memory on mount
  useEffect(() => {


    const session = getAiSession<IssueAgentTicketDraft>("bug");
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
      if (session.preset && (session.preset === "standard" || session.preset === "compact" || session.preset === "technical")) {
        setPreset(session.preset);
      }
      if (session.status === "processing" || isAiDomainProcessing("bug")) {
        setLoading(true);
      } else if (session.status === "completed" && session.resultDraft) {
        setRestoredDraft(session.resultDraft);
      }
    }

    const handleCompleted = (e: Event) => {
      const custom = e as CustomEvent<{ domain: string; result: IssueAgentTicketDraft }>;
      if (custom.detail?.domain === "bug" && custom.detail.result) {
        setLoading(false);
        setRestoredDraft(custom.detail.result);
        if (!isLocalSubmittingRef.current) {
          toast("AI finished structuring in background! Ready to review.", "success");
        }
      }
    };
    window.addEventListener("aksora:ai-session-completed", handleCompleted);
    return () => window.removeEventListener("aksora:ai-session-completed", handleCompleted);
  }, []);

  const handleNotesChange = (val: string) => {
    setInputNotes(val);
    saveAiSession("bug", { inputPrompt: val, project: activeProject, preset });
  };

  const syncSessionImages = (next: string[]) => {
    saveAiSession("bug", {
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
      const results = await Promise.all(
        accepted.map((file) => compressImageToWebp(file, { maxDimension: 1600, quality: 0.82 })),
      );
      const previewUrls = results.map((r) => r.dataUrl);
      const next = [...images, ...previewUrls].slice(0, MAX_IMAGES);
      setImages(next);
      syncSessionImages(next);
      toast(
        results.length === 1 ? "Screenshot attached" : `${results.length} screenshots attached`,
        "success",
      );
      // Upload to remote storage in the background without blocking thumbnail render
      results.forEach((r, i) => {
        void uploadCompressedDataUrl(r.dataUrl, accepted[i]?.name || "screenshot.webp").then((uploadedUrl) => {
          if (!uploadedUrl || uploadedUrl === r.dataUrl) return;
          setImages((prev) => {
            const swapped = prev.map((img) => (img === r.dataUrl ? uploadedUrl : img));
            syncSessionImages(swapped);
            return swapped;
          });
        });
      });
    } catch {
      toast("Failed to process screenshot", "error");
    }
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
      toast("Please describe the defect or attach a screenshot.", "error");
      textareaRef.current?.focus();
      return;
    }

    if (!isAiConfigured()) {
      setShowUnconfigured(true);
      return;
    }

    setLoading(true);
    isLocalSubmittingRef.current = true;

    let hasDuplicateWarning = false;

    try {
      const credentials = getActiveAiCredentials();
      const ticket = await runAiBackgroundProcess<IssueAgentTicketDraft>({
        domain: "bug",
        action: "issue_agent",
        payload: {
          prompt: inputNotes.trim(),
          project: activeProject,
          preset,
          imageBase64: images[0] || undefined,
          images: images.length > 0 ? images.map((img) => ({ base64: img, mimeType: "image/webp" })) : undefined,
          mimeType: "image/webp",
          customRules: formatJiraScopeHints(activeProject) || undefined,
        },
        aiCredentials: credentials,
        transformResponse: (data) => {
          const rawTicket = data?.ticket as IssueAgentTicketDraft | undefined;
          if (!rawTicket) {
            throw new Error(
              String(data?.assistantReply || "AI could not structure this input yet. Please add a bit more defect context and try again."),
            );
          }

          const duplicates = Array.isArray(data?.duplicateWarnings)
            ? (data.duplicateWarnings as Array<{
                id?: number;
                externalTicket?: string;
                title: string;
                status?: string;
                similarity: number;
              }>)
            : [];
          if (duplicates.length > 0) {
            hasDuplicateWarning = true;
            const dupLines = duplicates.map((d) => {
              const ref = d.externalTicket?.trim()
                ? d.externalTicket.trim()
                : d.id
                  ? `#${d.id}`
                  : "";
              const statusPart = d.status ? ` [${d.status}]` : "";
              return `- ${ref ? `${ref} ` : ""}${d.title}${statusPart} (${d.similarity}%)`;
            });
            toast(
              `Possible duplicate ticket${duplicates.length > 1 ? "s" : ""} found:\n${dupLines.join("\n")}`,
              "warning",
              { persist: true },
            );
          }

          const finalEvidence = mergeEvidenceValue({
            images,
            textSources: [inputNotes, typeof rawTicket.evidence === "string" ? rawTicket.evidence : ""],
            maxPerType: MAX_IMAGES,
          });
          return {
            ...rawTicket,
            evidence: finalEvidence,
          };
        },
      });

      if (!hasDuplicateWarning) {
        toast("Draft structured. Review and tweak before saving.", "success");
      }
      onSwitchToManual(ticket);
    } catch (err) {
      toast(humanizeErrorMessage(err, "Failed to structure issue"), "error");
    } finally {
      isLocalSubmittingRef.current = false;
      setLoading(false);
    }
  };

  // Handle keyboard shortcut (Ctrl+Enter / Cmd+Enter)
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

        {/* Central Input Card Container */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith("image/"));
            if (dropped.length > 0) void handleAttachImages(dropped);
          }}
          className={cn(
            "flex flex-col rounded-none border bg-white p-3.5 sm:p-4 shadow-2xs transition-all hover:border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15",
            isDragging ? "border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/20" : "border-slate-200",
          )}
        >
          {/* Screenshot Attachment Preview */}
          {images.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {images.map((src, idx) => (
                <div key={`${idx}-${src.slice(0, 24)}`} className="relative inline-block rounded-none border border-slate-200 bg-slate-50 p-1">
                  <img
                    src={src}
                    alt={`Screenshot attachment ${idx + 1}`}
                    onClick={() => setPreviewImage(src)}
                    title="Click to preview"
                    className="h-20 w-auto rounded-none object-contain border border-slate-200 cursor-zoom-in hover:opacity-90 transition"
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
          <AutoResizeTextarea
            ref={textareaRef}
            autoFocus
            value={inputNotes}
            onChange={(e) => handleNotesChange(e.target.value)}
            onPaste={handlePaste}
            rows={8}
            minHeight={200}
            maxHeight={420}
            placeholder="Describe the defect or improvement, paste stack trace / console log, or drag & drop / Ctrl+V a screenshot..."
            className="rounded-none border-0 p-0 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:ring-0 leading-relaxed"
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
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition cursor-pointer disabled:opacity-40 disabled:cursor-default"
              >
                <ImageIcon size={13} weight="bold" className="text-slate-500" />
                <span>{images.length >= MAX_IMAGES ? `Max ${MAX_IMAGES}/${MAX_IMAGES}` : "Attach Screenshot"}</span>
              </button>
            </div>

            {/* Right: Active AI Engine & Workspace Memory from settings */}
            <AiEngineControls
              onNavigateToSettings={() => onCancel?.()}
              hasAttachedImages={images.length > 0}
              memoryTooltip="Uses workspace AI memory, custom rules, and past bug history (modules & assignees) to auto-fill and structure reports."
            />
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
            <Robot size={13} weight="bold" />
          )}
          <span>Structure & Review</span>
        </button>
      </div>

      <AiUnconfiguredModal
        isOpen={showUnconfigured}
        onClose={() => setShowUnconfigured(false)}
        featureName="AI Issue Agent"
      />
      {previewImage && (
        <MediaLightbox
          url={previewImage}
          name="Screenshot preview"
          onClose={() => setPreviewImage(null)}
        />
      )}
    </div>
  );
}
