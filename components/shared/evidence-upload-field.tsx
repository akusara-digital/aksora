"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import {
  FileImage,
  LinkSimple,
  X,
  ArrowsOutSimple,
  CheckCircle,
  Plus,
  PencilSimple,
  UploadSimple,
} from "@phosphor-icons/react";
import { compressImageToWebp, formatFileSize, uploadCompressedDataUrl } from "@/lib/image-compress";
import { toast } from "@/components/ui/toast";
import { buildEvidenceFilename, cn, parseEvidenceValue } from "@/lib/utils";
import { openMediaPreview } from "@/components/shared/media-lightbox";
import { ImageAnnotatorModal } from "@/components/shared/image-annotator-modal";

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

function parseEvidenceItems(raw: string): { images: string[]; links: string[] } {
  const { images, links } = parseEvidenceValue(raw);
  return { images, links };
}

function serializeEvidenceItems(images: string[], links: string[]): string {
  const cleanLinks = links.map((l) => l.trim()).filter(Boolean).slice(0, MAX_IMAGES);
  const all = [...cleanLinks, ...images.slice(0, MAX_IMAGES)];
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
  const { images, links } = parseEvidenceItems(currentValue);

  const [activeTab, setActiveTab] = useState<"image" | "url">(
    images.length === 0 && links.length > 0 ? "url" : "image",
  );
  const [linkDraft, setLinkDraft] = useState("");
  const [editingLinkIndex, setEditingLinkIndex] = useState<number | null>(null);
  const [editingLinkDraft, setEditingLinkDraft] = useState("");
  const [compressing, setCompressing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [annotatingIndex, setAnnotatingIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replacingIndexRef = useRef<number | null>(null);
  const currentValueRef = useRef(currentValue);
  useEffect(() => {
    currentValueRef.current = currentValue;
  }, [currentValue]);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});

  const updateValue = useCallback(
    (newVal: string) => {
      currentValueRef.current = newVal;
      if (!isControlled) setInternalValue(newVal);
      onChange?.(newVal);
    },
    [isControlled, onChange],
  );

  const swapUploadedUrl = useCallback(
    (dataUrl: string, uploadedUrl: string) => {
      if (!uploadedUrl || uploadedUrl === dataUrl) return;
      setLocalPreviews((prev) => ({ ...prev, [uploadedUrl]: dataUrl }));
      const latest = parseEvidenceItems(currentValueRef.current);
      if (!latest.images.includes(dataUrl)) return;
      const nextImages = latest.images.map((img) => (img === dataUrl ? uploadedUrl : img));
      updateValue(serializeEvidenceItems(nextImages, latest.links));
    },
    [updateValue],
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
        // Show instant local preview right after fast client-side compression
        const previewUrls = results.map((r) => r.dataUrl);
        const nextImages = [...images, ...previewUrls].slice(0, MAX_IMAGES);
        updateValue(serializeEvidenceItems(nextImages, links));
        const last = results[results.length - 1];
        toast(
          results.length === 1
            ? `Image compressed to ${formatFileSize(last.compressedSize)}`
            : `${results.length} images compressed and attached`,
          "success",
        );
        // Upload to remote storage in the background without blocking thumbnail render
        results.forEach((r, i) => {
          const filename = accepted[i]?.name || buildEvidenceFilename("webp", { index: i });
          void uploadCompressedDataUrl(r.dataUrl, filename).then((uploadedUrl) => {
            swapUploadedUrl(r.dataUrl, uploadedUrl);
          });
        });
      } catch (err) {
        toast(err instanceof Error ? err.message : "Compression failed", "error");
      } finally {
        setCompressing(false);
      }
    },
    [disabled, images, links, updateValue, swapUploadedUrl],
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
    updateValue(serializeEvidenceItems(nextImages, links));
  };

  const addLink = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    if (links.length >= MAX_IMAGES) {
      toast(`Maximum ${MAX_IMAGES} external links allowed.`, "warning");
      return;
    }
    if (links.includes(clean)) {
      setLinkDraft("");
      return;
    }
    updateValue(serializeEvidenceItems(images, [...links, clean]));
    setLinkDraft("");
  };

  const removeLinkAt = (index: number) => {
    if (editingLinkIndex === index) {
      setEditingLinkIndex(null);
      setEditingLinkDraft("");
    }
    updateValue(serializeEvidenceItems(images, links.filter((_, i) => i !== index)));
  };

  const commitEditLink = (index: number) => {
    const clean = editingLinkDraft.trim();
    setEditingLinkIndex(null);
    setEditingLinkDraft("");
    if (!clean) {
      removeLinkAt(index);
      return;
    }
    if (clean === links[index]) return;
    if (links.some((l, i) => i !== index && l === clean)) {
      toast("This link is already attached.", "warning");
      return;
    }
    const nextLinks = [...links];
    nextLinks[index] = clean;
    updateValue(serializeEvidenceItems(images, nextLinks));
  };

  const handleReplaceImage = useCallback(
    async (index: number, file: File) => {
      if (disabled || !file.type.startsWith("image/")) {
        if (!file.type.startsWith("image/")) toast("Please upload a valid image file", "warning");
        return;
      }
      setCompressing(true);
      try {
        const compressed = await compressImageToWebp(file);
        const nextImages = [...images];
        nextImages[index] = compressed.dataUrl;
        updateValue(serializeEvidenceItems(nextImages, links));
        toast(`Image replaced (${formatFileSize(compressed.compressedSize)})`, "success");
        void uploadCompressedDataUrl(compressed.dataUrl, file.name || buildEvidenceFilename("webp")).then((uploadedUrl) => {
          swapUploadedUrl(compressed.dataUrl, uploadedUrl);
        });
      } catch (err) {
        toast(err instanceof Error ? err.message : "Compression failed", "error");
      } finally {
        setCompressing(false);
      }
    },
    [disabled, images, links, updateValue, swapUploadedUrl],
  );

  return (
    <div onPaste={handlePaste} className={cn("w-full space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs", className)}>
      <input type="hidden" name={name} value={currentValue} />

      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("image")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer",
              activeTab === "image" ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:text-slate-900",
            )}
          >
            <FileImage size={13} weight="bold" />
            <span>Screenshot{images.length > 0 ? ` (${images.length}/${MAX_IMAGES})` : ""}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("url")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer",
              activeTab === "url" ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:text-slate-900",
            )}
          >
            <LinkSimple size={13} weight="bold" />
            <span>External Link{links.length > 0 ? ` (${links.length}/${MAX_IMAGES})` : ""}</span>
          </button>
        </div>

        {activeTab === "url" && links.length > 0 && (
          <button
            type="button"
            onClick={() => {
              updateValue(serializeEvidenceItems(images, []));
              setLinkDraft("");
            }}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-800 transition"
          >
            <X size={12} weight="bold" />
            Clear links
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
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        disabled={disabled || compressing}
        onChange={(e) => {
          const file = e.target.files?.[0];
          const idx = replacingIndexRef.current;
          replacingIndexRef.current = null;
          if (file && idx !== null) void handleReplaceImage(idx, file);
          e.target.value = "";
        }}
      />

      {activeTab === "image" && (
        <div className="space-y-2">
          {images.length > 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <CheckCircle size={14} weight="bold" className="text-emerald-600" />
                  <span>{images.length} Image{images.length > 1 ? "s" : ""} Attached</span>
                </div>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => updateValue(serializeEvidenceItems([], links))}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-800 transition"
                  >
                    <X size={12} weight="bold" />
                    Clear all
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {images.map((src, idx) => {
                  const displaySrc = localPreviews[src] || src;
                  return (
                  <div
                    key={idx}
                    className="group relative h-16 overflow-hidden rounded-lg border border-slate-200 bg-slate-900"
                  >
                    <img src={displaySrc} alt={`Evidence ${idx + 1}`} className="h-full w-full object-cover" />
                    <div className="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/45 opacity-0 group-hover:opacity-100 transition">
                      <button
                        type="button"
                        onClick={() => openMediaPreview(displaySrc)}
                        className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white hover:bg-slate-800 transition cursor-pointer"
                        title="Preview image"
                      >
                        <ArrowsOutSimple size={13} weight="bold" />
                      </button>
                      {!disabled && (
                        <button
                          type="button"
                          onClick={() => {
                            replacingIndexRef.current = idx;
                            replaceInputRef.current?.click();
                          }}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white hover:bg-blue-600 transition cursor-pointer"
                          title="Replace image"
                        >
                          <UploadSimple size={13} weight="bold" />
                        </button>
                      )}
                    </div>
                    {!disabled && (
                      <>
                        <button
                          type="button"
                          onClick={() => setAnnotatingIndex(idx)}
                          className="absolute top-1 left-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white hover:bg-blue-600 transition"
                          title="Annotate image"
                        >
                          <PencilSimple size={10} weight="bold" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImageAt(idx)}
                          className="absolute top-1 right-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white hover:bg-rose-600 transition"
                          title="Remove image"
                        >
                          <X size={10} weight="bold" />
                        </button>
                      </>
                    )}
                  </div>
                  );
                })}
                {images.length < MAX_IMAGES && !disabled && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex h-16 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-blue-300 bg-white/80 text-[11px] font-bold text-blue-700 hover:border-blue-500 hover:bg-blue-50/70 transition cursor-pointer"
                  >
                    <Plus size={15} weight="bold" />
                    <span>Add ({images.length}/{MAX_IMAGES})</span>
                  </button>
                )}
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
                "group relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-4 text-center cursor-pointer transition",
                isDragging ? "border-blue-500 bg-blue-50/40" : "border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/20",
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
        <div className="space-y-2">
          {links.length > 0 && (
            <div className="space-y-1.5">
              {links.map((item, idx) => (
                editingLinkIndex === idx && !disabled ? (
                  <div key={`${idx}-editing`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={editingLinkDraft}
                      onChange={(e) => setEditingLinkDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          commitEditLink(idx);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          setEditingLinkIndex(null);
                          setEditingLinkDraft("");
                        }
                      }}
                      onBlur={() => commitEditLink(idx)}
                      className="h-8 flex-1 rounded-lg border border-blue-400 bg-white px-2.5 text-[11px] font-medium text-slate-900 outline-none ring-2 ring-blue-100"
                    />
                  </div>
                ) : (
                  <div
                    key={`${idx}-${item}`}
                    className={cn(
                      "group flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 transition",
                      !disabled && "hover:border-blue-300 hover:bg-blue-50/40",
                    )}
                  >
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        if (disabled) return;
                        setEditingLinkIndex(idx);
                        setEditingLinkDraft(item);
                      }}
                      className={cn(
                        "flex min-w-0 flex-1 items-center gap-1.5 text-left",
                        !disabled && "cursor-pointer",
                      )}
                      title={disabled ? item : "Click to edit link"}
                    >
                      <span className="truncate text-[11px] font-medium text-slate-700 group-hover:text-blue-700">
                        {item}
                      </span>
                      {!disabled && (
                        <PencilSimple
                          size={11}
                          weight="bold"
                          className="shrink-0 text-slate-400 opacity-0 transition group-hover:opacity-100 group-hover:text-blue-600"
                        />
                      )}
                    </button>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={() => removeLinkAt(idx)}
                        className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-rose-600 transition cursor-pointer"
                        title="Remove link"
                      >
                        <X size={12} weight="bold" />
                      </button>
                    )}
                  </div>
                )
              ))}
            </div>
          )}
          {links.length < MAX_IMAGES ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLink(linkDraft);
                  }
                }}
                onBlur={() => {
                  if (linkDraft.trim()) addLink(linkDraft);
                }}
                disabled={disabled}
                placeholder={placeholder || "e.g. https://example.com/evidence"}
                className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-500 shadow-2xs"
              />
              <button
                type="button"
                disabled={disabled || !linkDraft.trim()}
                onClick={() => addLink(linkDraft)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Plus size={13} weight="bold" />
                Add ({links.length}/{MAX_IMAGES})
              </button>
            </div>
          ) : (
            <p className="text-[11px] font-medium text-amber-700">
              Maximum {MAX_IMAGES} external links reached. Remove one to add another.
            </p>
          )}
          <p className="text-[10px] text-slate-400">
            Up to {MAX_IMAGES} external links, preserved alongside uploaded screenshots.
          </p>
        </div>
      )}
      <ImageAnnotatorModal
        src={annotatingIndex !== null ? (images[annotatingIndex] ?? null) : null}
        onClose={() => setAnnotatingIndex(null)}
        onSave={(newSrc) => {
          if (annotatingIndex === null) return;
          const next = [...images];
          next[annotatingIndex] = newSrc;
          updateValue(serializeEvidenceItems(next, links));
        }}
      />
    </div>
  );
}
