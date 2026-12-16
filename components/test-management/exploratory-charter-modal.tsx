"use client";

import { useEffect, useState } from "react";
import { Compass } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { ModalShell } from "@/components/ui/modal-shell";
import { ModalProjectSelector } from "@/components/projects/modal-project-selector";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { CustomSelect } from "@/components/ui/custom-select";
import type { ExploratorySessionItem } from "./exploratory-session-view";

interface ExploratoryCharterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (session: ExploratorySessionItem) => void;
}

export function ExploratoryCharterModal({
  isOpen,
  onClose,
  onCreated,
}: ExploratoryCharterModalProps) {
  const [newTitle, setNewTitle] = useState("");
  const [newCharter, setNewCharter] = useState("");
  const [newProject, setNewProject] = useState("");
  const [projectOptions, setProjectOptions] = useState<Array<{ label: string; value: string }>>([]);
  const [newEnvironment, setNewEnvironment] = useState("staging");
  const [newDuration, setNewDuration] = useState(45);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/projects")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const items = Array.isArray(json) ? json : json?.data;
        if (!Array.isArray(items)) return;
        const opts = items
          .map((p: { name?: string; key?: string }) => ({
            value: String(p.name || "").trim(),
            label: p.key ? `[${p.key}] ${p.name}` : String(p.name || "").trim(),
          }))
          .filter((o: { value: string }) => Boolean(o.value));
        setProjectOptions(opts);
        if (opts.length > 0) setNewProject((prev) => prev || opts[0].value);
      })
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      toast("Charter title is required", "warning");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/exploratory-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          charter: newCharter,
          project: newProject,
          environment: newEnvironment,
          targetDurationMinutes: newDuration,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create charter");

      const created = json.data as ExploratorySessionItem;
      onCreated(created);
      onClose();
      setNewTitle("");
      setNewCharter("");
      toast("Charter started!", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Creation failed", "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="New Exploratory Charter (SBTM)"
      titleAccessory={
        <ModalProjectSelector
          project={newProject}
          onProjectChange={setNewProject}
          projectOptions={projectOptions}
        />
      }
      icon={<Compass size={20} weight="bold" className="text-blue-600" />}
      maxWidth="lg"
    >
      <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
              Charter Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Payment Gateway Retry & Webhook Duplication"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-hidden"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
              Charter Objective & Mission
            </label>
            <AutoResizeTextarea
              rows={3}
              maxHeight={220}
              placeholder="Explore [target/feature] with [resources/tools] to uncover [potential risks/bugs]..."
              value={newCharter}
              onChange={(e) => setNewCharter(e.target.value)}
              className="px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Environment
              </label>
              <CustomSelect
                value={newEnvironment}
                onChange={setNewEnvironment}
                options={[
                  { value: "staging", label: "Staging" },
                  { value: "production", label: "Production" },
                  { value: "dev", label: "Dev" },
                ]}
                className="h-8 rounded-lg border-slate-300 px-2.5 py-1.5 text-xs font-medium"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Timebox
              </label>
              <CustomSelect
                value={String(newDuration)}
                onChange={(val) => setNewDuration(Number(val))}
                options={[
                  { value: "15", label: "15 mins" },
                  { value: "30", label: "30 mins" },
                  { value: "45", label: "45 mins" },
                  { value: "60", label: "60 mins" },
                  { value: "90", label: "90 mins" },
                ]}
                className="h-8 rounded-lg border-slate-300 px-2.5 py-1.5 text-xs font-medium"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {creating ? "Launching..." : "Launch Charter"}
            </button>
          </div>
        </form>
    </ModalShell>
  );
}
