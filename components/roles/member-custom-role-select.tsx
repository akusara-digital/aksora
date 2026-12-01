"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { CustomSelect } from "@/components/ui/custom-select";

type Props = {
  userId: number;
  value: number | null;
  roles: { id: number; name: string }[];
};

export function MemberCustomRoleSelect({ userId, value, roles }: Props) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const change = async (next: string) => {
    setSaving(true);
    const res = await fetch(`/api/workspace-members/${userId}/custom-role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customRoleId: next ? Number(next) : null }),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return toast(json.error || "Failed to update role.", "error");
    toast("Custom role updated", "success");
    router.refresh();
  };

  return (
    <CustomSelect
      aria-label="Custom role"
      value={value ? String(value) : ""}
      disabled={saving}
      onChange={change}
      placeholder="Built-in role"
      options={[
        { value: "", label: "Built-in role" },
        ...roles.map((r) => ({ value: String(r.id), label: r.name })),
      ]}
      className="h-8 w-auto min-w-[130px] border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-800"
    />
  );
}
