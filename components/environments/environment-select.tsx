"use client";

import { useEffect, useState } from "react";
import { CustomSelect } from "@/components/ui/custom-select";

type EnvOption = { id: number; name: string; project: string; enabled: boolean };

/** Dropdown of enabled test environments; value "" means no environment. */
export function EnvironmentSelect({
  value,
  onChange,
  className,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  id?: string;
}) {
  const [options, setOptions] = useState<EnvOption[]>([]);

  useEffect(() => {
    fetch("/api/test-environments")
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((d) => setOptions((d.data || []).filter((e: EnvOption) => e.enabled)))
      .catch(() => setOptions([]));
  }, []);

  return (
    <CustomSelect
      id={id}
      aria-label="Environment"
      value={value}
      onChange={onChange}
      placeholder="No environment"
      options={[
        { value: "", label: "No environment" },
        ...options.map((e) => ({
          value: String(e.id),
          label: e.project ? `${e.project} / ${e.name}` : e.name,
        })),
      ]}
      className={className ?? "h-10 border-slate-300 px-3 text-xs font-medium text-slate-900"}
    />
  );
}
