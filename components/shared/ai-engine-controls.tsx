"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { GearSix, WifiHigh, CircleNotch, Warning } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import {
  AI_CONFIG_CHANGED_EVENT,
  getActiveAiConfig,
  setActiveAiConfig,
  getActiveAiCredentials,
  getStoredProviderModels,
  get9RouterPublicConfig,
  setStoredProviderModels,
  set9RouterPublicConfig,
} from "@/lib/ai-keys";
import { AI_PROVIDER_LABELS, DEFAULT_AI_MODELS, isVisionCapableModel, type SupportedProvider } from "@/lib/ai-types";
import { CustomSelect } from "@/components/ui/custom-select";
import { toast } from "@/components/ui/toast";

interface AiEngineControlsProps {
  onNavigateToSettings?: () => void;
  leadingSlot?: React.ReactNode;
  memoryTooltip?: string;
  hasAttachedImages?: boolean;
}

export function AiEngineControls({ onNavigateToSettings, leadingSlot, memoryTooltip, hasAttachedImages = false }: AiEngineControlsProps) {
  const [engine, setEngine] = useState<{ provider: string; model: string }>({ provider: "", model: "" });
  const [models, setModels] = useState<string[]>([]);
  const [pinging, setPinging] = useState(false);
  const [pingOk, setPingOk] = useState<boolean | null>(null);

  const syncFromStorage = useCallback(() => {
    const active = getActiveAiConfig();
    setEngine(active);
    if (!active.provider) {
      setModels([]);
      return { active, list: [] as string[] };
    }
    const list =
      active.provider === "9router-public"
        ? get9RouterPublicConfig().models || []
        : getStoredProviderModels(active.provider);
    const defaults = DEFAULT_AI_MODELS[active.provider as SupportedProvider] || [];
    const merged = Array.from(
      new Set([active.model, ...list, ...defaults].map((m) => String(m || "").trim()).filter(Boolean)),
    );
    setModels(merged);
    return { active, list };
  }, []);

  useEffect(() => {
    const { active, list } = syncFromStorage();

    const handleSync = () => {
      syncFromStorage();
    };
    window.addEventListener(AI_CONFIG_CHANGED_EVENT, handleSync);
    window.addEventListener("storage", handleSync);

    let cancelled = false;
    if (active.provider && list.length <= 1) {
      const creds = getActiveAiCredentials();
      fetch("/api/ai/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: creds.provider || active.provider,
          api_key: creds.apiKey || "",
          model: active.model || creds.model || "",
          public_url: creds.publicUrl || "",
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data?.valid || !Array.isArray(data.models) || data.models.length === 0) return;
          const fetched = data.models.map((m: unknown) => String(m || "").trim()).filter(Boolean);
          setModels((prev) => Array.from(new Set([...fetched, ...prev])));
          if (active.provider === "9router-public") {
            const cfg = get9RouterPublicConfig();
            set9RouterPublicConfig({ ...cfg, models: fetched });
          } else {
            setStoredProviderModels(active.provider, fetched);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      window.removeEventListener(AI_CONFIG_CHANGED_EVENT, handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, [syncFromStorage]);

  const modelOptions = useMemo(
    () => models.map((m) => ({ value: m, label: m })),
    [models],
  );

  const handleModelChange = (newModel: string) => {
    if (!engine.provider || !newModel) return;
    setActiveAiConfig(engine.provider, newModel);
    if (engine.provider === "9router-public") {
      const cfg = get9RouterPublicConfig();
      set9RouterPublicConfig({ ...cfg, selectedModel: newModel });
    }
    setEngine((prev) => ({ ...prev, model: newModel }));
    setPingOk(null);
    toast(`Model switched to ${newModel}`, "success");
  };

  const handlePing = async () => {
    if (pinging || !engine.provider) return;
    setPinging(true);
    const start = performance.now();
    try {
      const creds = getActiveAiCredentials();
      const res = await fetch("/api/ai/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: creds.provider || engine.provider,
          api_key: creds.apiKey || "",
          model: engine.model || creds.model || "",
          public_url: creds.publicUrl || "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      const latencyMs = Math.round(performance.now() - start);
      if (!res.ok || !data.valid) {
        setPingOk(false);
        toast(data.message || "AI ping failed. Check Settings.", "error");
        return;
      }
      setPingOk(true);
      if (Array.isArray(data.models) && data.models.length > 0) {
        const fetched = data.models.map(String);
        setModels(fetched);
        if (engine.provider === "9router-public") {
          const cfg = get9RouterPublicConfig();
          set9RouterPublicConfig({ ...cfg, models: fetched });
        } else {
          setStoredProviderModels(engine.provider, fetched);
        }
      }
      toast(`Ping OK (${latencyMs}ms) — ${engine.model || engine.provider}`, "success");
    } catch (err) {
      setPingOk(false);
      toast(err instanceof Error ? err.message : "AI ping failed.", "error");
    } finally {
      setPinging(false);
    }
  };

  const providerLabel = engine.provider
    ? AI_PROVIDER_LABELS[engine.provider as SupportedProvider]?.label || engine.provider
    : "";

  const statusDot = pingOk === false ? "bg-rose-500" : engine.provider ? "bg-emerald-500" : "bg-amber-400";
  const showNonVisionWarning =
    hasAttachedImages && Boolean(engine.provider) && !isVisionCapableModel(engine.provider, engine.model);

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500">
      {leadingSlot}

      {showNonVisionWarning && (
        <Link
          href="/settings/ai"
          onClick={() => onNavigateToSettings?.()}
          title={`"${engine.model || providerLabel}" is text-only and cannot read attached screenshots. Switch to a vision model (e.g. Gemini Flash/Pro, GPT-4o, Claude 3.5+).`}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-[10px] font-semibold text-amber-800 hover:bg-amber-100 transition whitespace-nowrap"
        >
          <Warning size={12} weight="bold" className="text-amber-600 shrink-0" />
          <span>Model cannot read images</span>
        </Link>
      )}

      {memoryTooltip && (
        <span
          title={memoryTooltip}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2 text-[10px] font-bold text-slate-600 cursor-help whitespace-nowrap"
        >
          <span>Memory Active</span>
          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold text-slate-600">
            ?
          </span>
        </span>
      )}

      {engine.provider ? (
        <span className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap px-1">
          <span className={cn("inline-block h-1.5 w-1.5 rounded-full", statusDot)} />
          <span>{providerLabel}</span>
        </span>
      ) : (
        <Link
          href="/settings/ai"
          onClick={() => onNavigateToSettings?.()}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap px-1 text-amber-700 hover:text-blue-600 hover:underline transition"
        >
          <span className={cn("inline-block h-1.5 w-1.5 rounded-full", statusDot)} />
          <span>Not configured (Settings)</span>
        </Link>
      )}

      {engine.provider && modelOptions.length > 0 && (
        <div className="w-40 sm:w-44 shrink-0">
          <CustomSelect
            size="sm"
            value={engine.model}
            onChange={handleModelChange}
            options={modelOptions}
            searchable
            searchPlaceholder="Search models..."
            placeholder="Select model..."
            aria-label="Select AI Model"
            menuClassName="min-w-[240px]"
          />
        </div>
      )}

      {engine.provider && (
        <button
          type="button"
          onClick={handlePing}
          disabled={pinging}
          title="Test AI connection & refresh models"
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pinging ? (
            <CircleNotch size={12} weight="bold" className="animate-spin text-blue-600" />
          ) : (
            <WifiHigh
              size={12}
              weight="bold"
              className={cn(pingOk === true ? "text-emerald-600" : pingOk === false ? "text-rose-500" : "text-slate-500")}
            />
          )}
          <span>{pinging ? "Pinging..." : "Ping"}</span>
        </button>
      )}

      <Link
        href="/settings/ai"
        onClick={() => onNavigateToSettings?.()}
        title="Open AI & Models Settings"
        aria-label="Open AI & Models Settings"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
      >
        <GearSix size={13} weight="bold" />
      </Link>
    </div>
  );
}
