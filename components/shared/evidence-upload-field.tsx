"use client";

import { useState, useRef, useCallback } from "react";
import {
  FileImage,
  LinkSimple,
  X,
  ArrowsOutSimple,
  CheckCircle,
  Plus,
} from "@phosphor-icons/react";
import { compressImageToWebp, formatFileSize } from "@/lib/image-compress";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const MAX_IMAGES = 10;

interface EvidenceUploadFieldProps {
  name?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (val: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

function parseEvidenceItems(raw: string): { images: string[]; link: string } {
  const trimmed = (raw || "").trim();
  if (!trimmed) return { images: [], link: "" };
  let list: string[] = [trimmed];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        list = parsed.map((v) => String(v ?? "").trim()).filter(Boolean);
      }
    } catch {
      list = [trimmed];
    }
  }
  const images = list.filter((v) => v.startsWith("data:image/"));
  const link = list.find((v) => !v.startsWith("data:image/")) || "";
  return { images, link };
}

function serializeEvidenceItems(images: string[], link: string): string {
  const cleanLink = link.trim();
  const all = [...(cleanLink ? [cleanLink] : []), ...images.slice(0, MAX_IMAGES)];
  if (all.length === 0) return "";
  if (all.length === 1) return all[0];
  return JSON.stringify(all);
}

export function EvidenceUploadField({
  name = "evidence",
  defaultValue = "",
  value: controlledValue,
  onChange,
  placeholder = "Upload screenshot or paste image",
  disabled = false,
  className,
}: EvidenceUploadFieldProps) {
  const isControlled = controlledValue !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue || "");
  const currentValue = isControlled ? controlledValue : internalValue;
  const { images, link } = parseEvidenceItems(currentValue);

  const [activeTab, setActiveTab] = useState<"image" | "url">(
    images.length === 0 && link ? "url" : "image",
  );
  const [compressing, setCompressing] = useState(false);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateValue = useCallback(
    (newVal: string) => {
      if (!isControlled) setInternalValue(newVal);
      onChange?.(newVal);
    },
    [isControlled, onChange],
  );

  const handleProcessImages = useCallback(
    async (files: File[]) => {
      if (disabled || files.length === 0) return;
      const validFiles = files.filter((f) => f.type.startsWith("image/"));
      if (validFiles.length === 0) {
        toast("Please upload a valid image file", "warning");
        return;
      }

      const remaining = MAX_IMAGES - images.length;
      if (remaining <= 0) {
        toast(`Maximum ${MAX_IMAGES} images allowed.`, "warning");
        return;
      }
      const accepted = validFiles.slice(0, remaining);
      if (validFiles.length > remaining) {
        toast(`Maximum ${MAX_IMAGES} images allowed. Extra images were skipped.`, "warning");
      }

      setCompressing(true);
      try {
        const results = await Promise.all(
          accepted.map((file) => compressImageToWebp(file)),
        );
        const nextImages = [...images, ...results.map((r) => r.dataUrl)].slice(0, MAX_IMAGES);
        updateValue(serializeEvidenceItems(nextImages, link));
        const last = results[results.length - 1];
        setLastSummary(
          `${formatFileSize(last.originalSize)} → ${formatFileSize(last.compressedSize)} (${last.compressionRatio}% smaller)`,
        );
        toast(
          results.length === 1
            ? `Image compressed to ${formatFileSize(last.compressedSize)}`
            : `${results.length} images compressed and attached`,
          "success",
        );
      } catch (err) {
        toast(err instanceof Error ? err.message : "Compression failed", "error");
      } finally {
        setCompressing(false);
      }
    },
    [disabled, images, link, updateValue],
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (disabled) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          const blob = items[i].getAsFile();
          if (blob) pastedFiles.push(blob);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        setActiveTab("image");
        void handleProcessImages(pastedFiles);
      }
    },
    [disabled, handleProcessImages],
  );

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) void handleProcessImages(files);
  };

  const removeImageAt = (index: number) => {
    const nextImages = images.filter((_, i) => i !== index);
    updateValue(serializeEvidenceItems(nextImages, link));
    if (nextImages.length === 0) setLastSummary(null);
  };

  return (
    <div onPaste={handlePaste} className={cn("w-full space-y-2 text-xs", className)}>
      <input type="hidden" name={name} value={currentValue} />

      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("image")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold transition",
              activeTab === "image" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600 hover:text-slate-900",
            )}
          >
            <FileImage size={13} weight="bold" />
            <span>Screenshot{images.length > 0 ? ` (${images.length}/${MAX_IMAGES})` : ""}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("url")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold transition",
              activeTab === "url" ? "bg-white text-blue-700 shadow-xs" : "text-slate-600 hover:text-slate-900",
            )}
          >
            <LinkSimple size={13} weight="bold" />
            <span>External Link{link ? " •" : ""}</span>
          </button>
        </div>

        {activeTab === "image" && images.length > 0 && (
          <button
            type="button"
            onClick={() => {
              updateValue(serializeEvidenceItems([], link));
              setLastSummary(null);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-800 transition"
          >
            <X size={12} weight="bold" />
            Clear images
          </button>
        )}
        {activeTab === "url" && link && (
          <button
            type="button"
            onClick={() => updateValue(serializeEvidenceItems(images, ""))}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-800 transition"
          >
            <X size={12} weight="bold" />
            Clear link
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        disabled={disabled || compressing}
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) void handleProcessImages(files);
          e.target.value = "";
        }}
      />

      {activeTab === "image" && (
        <div className="space-y-2">
          {images.length > 0 ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <CheckCircle size={14} weight="bold" className="text-emerald-600" />
                  <span>{images.length} Image{images.length > 1 ? "s" : ""} Attached</span>
                  <span className="rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[10px] font-bold">
                    WebP
                  </span>
                  {lastSummary && <span className="text-[11px] font-normal text-slate-500">{lastSummary}</span>}
                </div>
                {images.length < MAX_IMAGES && !disabled && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50 transition"
                  >
                    <Plus size={12} weight="bold" />
                    Add ({images.length}/{MAX_IMAGES})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {images.map((src, idx) => (
                  <div
                    key={`${idx}-${src.slice(0, 24)}`}
                    className="group relative h-16 overflow-hidden rounded-lg border border-slate-200 bg-slate-900"
                  >
                    <img src={src} alt={`Evidence ${idx + 1}`} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setLightboxSrc(src)}
                      className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition text-white"
                      title="Preview image"
                    >
                      <ArrowsOutSimple size={15} weight="bold" />
                    </button>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={() => removeImageAt(idx)}
                        className="absolute top-1 right-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white hover:bg-rose-600 transition"
                        title="Remove image"
                      >
                        <X size={10} weight="bold" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!disabled) setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDragging(false);
              }}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "group relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center cursor-pointer transition",
                isDragging ? "border-blue-500 bg-blue-50/70" : "border-slate-300/80 bg-slate-50/50 hover:border-blue-400 hover:bg-blue-50/30",
                compressing && "pointer-events-none opacity-60",
              )}
            >
              <p className="text-xs font-bold text-slate-700">
                {compressing ? (
                  "Compressing image..."
                ) : (
                  <>
                    <span className="text-blue-600 underline">Click to upload</span>, drag &amp; drop, or paste (max {MAX_IMAGES})
                  </>
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {activeTab === "url" && (
        <div>
          <input
            type="text"
            value={link}
            onChange={(e) => updateValue(serializeEvidenceItems(images, e.target.value))}
            disabled={disabled}
            placeholder={placeholder || "e.g. https://bugsnap.akusaraproject.my.id/v/..."}
            className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-500 shadow-2xs"
          />
          <p className="mt-1 text-[10px] text-slate-400">
            External link is preserved alongside uploaded screenshots.
          </p>
        </div>
      )}

      {lightboxSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => setLightboxSrc(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-xl bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              className="absolute top-3 right-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/90 transition"
            >
              <X size={16} weight="bold" />
            </button>
            <img src={lightboxSrc} alt="Enlarged Evidence" className="max-h-[85vh] max-w-[85vw] object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
