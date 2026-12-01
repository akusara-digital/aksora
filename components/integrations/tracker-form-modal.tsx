"use client";

import { useState } from "react";
import { ModalShell } from "@/components/ui/modal-shell";
import { InlineAlert } from "@/components/ui/inline-alert";
import { FieldHelpTooltip } from "@/components/integrations/field-help-tooltip";
import { ProviderLogo } from "@/components/integrations/provider-logo";

export type TrackerKind = "jira" | "trello" | "lark" | "github";

export type IssueTrackerItem = {
  id: number;
  kind: TrackerKind;
  name: string;
  config: Record<string, string>;
  enabled: boolean;
  hasSecret: boolean;
};

export type FieldDef = {
  key: string;
  label: string;
  placeholder: string;
  hint: string;
  required?: boolean;
  normalize?: (value: string) => string;
};

const normalizeHost = (v: string) => {
  const t = v.trim();
  if (!t) return t;
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).host || t;
  } catch {
    return t.replace(/^https?:\/\//i, "").split("/")[0] || t;
  }
};

export const KIND_FIELDS: Record<TrackerKind, FieldDef[]> = {
  jira: [
    {
      key: "host",
      label: "Jira site",
      placeholder: "your-team.atlassian.net",
      hint: "Atlassian Cloud hostname (full URLs are auto-trimmed).",
      required: true,
      normalize: normalizeHost,
    },
    {
      key: "email",
      label: "Account email",
      placeholder: "you@company.com",
      hint: "Atlassian account email that owns the API token.",
      required: true,
    },
    {
      key: "projectKey",
      label: "Project key",
      placeholder: "QA",
      hint: "Uppercase project key from your Jira project URL.",
      required: true,
      normalize: (v) => v.trim().toUpperCase(),
    },
  ],
  trello: [
    {
      key: "boardId",
      label: "Board ID",
      placeholder: "AbCd1234",
      hint: "Short ID from trello.com/b/<BoardID>/... (full board URLs are auto-extracted).",
      normalize: (v) => {
        const m = v.trim().match(/trello\.com\/b\/([a-zA-Z0-9]+)/i);
        return m ? m[1] : v.trim();
      },
    },
    {
      key: "listId",
      label: "List ID",
      placeholder: "5f8a1b2c3d4e5f6a7b8c9d0e",
      hint: "24-char list ID (open trello.com/b/<BoardID>.json and copy lists[].id).",
    },
    {
      key: "apiKey",
      label: "API key",
      placeholder: "32-character hex key",
      hint: "Power-Up API key from trello.com/power-ups/admin.",
    },
  ],
  lark: [
    {
      key: "appId",
      label: "App ID",
      placeholder: "cli_xxxxxxxx",
      hint: "Starts with cli_ from Lark Open Platform > Credentials & Basic Info.",
    },
    {
      key: "baseToken",
      label: "Base app token",
      placeholder: "bascnxxxxxxxx",
      hint: "Segment after /base/ in the Base URL (full Base URLs are auto-extracted).",
      normalize: (v) => {
        const m = v.trim().match(/\/base\/([a-zA-Z0-9]+)/i);
        return m ? m[1] : v.trim();
      },
    },
    {
      key: "tableId",
      label: "Table ID",
      placeholder: "tblxxxxxxxx",
      hint: "Starts with tbl from ?table=tbl... in the Base URL.",
      normalize: (v) => {
        const m = v.trim().match(/[?&]table=(tbl[a-zA-Z0-9]+)/i);
        return m ? m[1] : v.trim();
      },
    },
  ],
  github: [
    {
      key: "owner",
      label: "Repository owner",
      placeholder: "akusara-digital",
      hint: "GitHub organization or username.",
    },
    {
      key: "repo",
      label: "Repository name",
      placeholder: "aksora",
      hint: "Repository slug without .git.",
    },
  ],
};

export const SECRET_LABEL: Record<TrackerKind, string> = {
  jira: "API token",
  trello: "API token",
  lark: "App secret",
  github: "Personal access token",
};

export const SECRET_HINT: Record<TrackerKind, string> = {
  jira: "Generate at id.atlassian.com/manage-profile/security/api-tokens. Stored encrypted.",
  trello: "Generate a Trello REST API token from Power-Ups Admin. Stored encrypted.",
  lark: "App Secret from Lark Open Platform > Credentials & Basic Info. Stored encrypted.",
  github: "Fine-grained or classic PAT with Issues (Read & Write) scope. Stored encrypted.",
};

export const KIND_GUIDE: Record<TrackerKind, { docsUrl: string; docsLabel: string; summary: string }> = {
  jira: {
    docsUrl: "https://id.atlassian.com/manage-profile/security/api-tokens",
    docsLabel: "Create Atlassian API token",
    summary: "Uses Jira Cloud REST API v3 (Basic auth: email + API token).",
  },
  trello: {
    docsUrl: "https://trello.com/power-ups/admin",
    docsLabel: "Trello Power-Ups Admin",
    summary: "Uses Trello REST API v1 (API key + user token).",
  },
  lark: {
    docsUrl: "https://open.larksuite.com/app",
    docsLabel: "Lark Open Platform",
    summary: "Uses Bitable v1 API. Grant bitable:app permission and add the app to the Base.",
  },
  github: {
    docsUrl: "https://github.com/settings/tokens",
    docsLabel: "GitHub Access Tokens",
    summary: "Uses GitHub REST API v3 with Issues (Read & Write) scope.",
  },
};

export const KIND_LABEL: Record<TrackerKind, string> = {
  jira: "Jira",
  trello: "Trello",
  lark: "Lark Base",
  github: "GitHub",
};

const inputClass =
  "w-full h-9 border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";
const labelClass = "block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1";

export function getDefaultTrackerName(kind: TrackerKind, config: Record<string, string>): string {
  if (kind === "jira" && config.projectKey?.trim()) return `Jira (${config.projectKey.trim().toUpperCase()})`;
  if (kind === "github" && config.owner?.trim() && config.repo?.trim()) return `${config.owner.trim()}/${config.repo.trim()}`;
  return KIND_LABEL[kind];
}

export function TrackerFormModal({
  initial,
  defaultKind = "jira",
  onClose,
  onSaved,
}: {
  initial: IssueTrackerItem | null;
  defaultKind?: TrackerKind;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<TrackerKind>(initial?.kind ?? defaultKind);
  const [name, setName] = useState(initial?.name ?? "");
  const [config, setConfig] = useState<Record<string, string>>(initial?.config ?? { issueType: "Bug" });
  const [secret, setSecret] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const effectiveName = name.trim() || getDefaultTrackerName(kind, config);
      const effectiveConfig = kind === "jira" ? { issueType: "Bug", ...config } : config;
      const body = initial
        ? { name: effectiveName, config: effectiveConfig, ...(secret.trim() ? { secret } : {}) }
        : { kind, name: effectiveName, config: effectiveConfig, secret };
      const res = await fetch(initial ? `/api/issue-trackers/${initial.id}` : "/api/issue-trackers", {
        method: initial ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to save tracker.");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save tracker.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell isOpen onClose={onClose} title={initial ? "Edit tracker" : "Add tracker"} maxWidth="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <InlineAlert variant="error" message={error} />}

        {!initial && (
          <div>
            <span className={labelClass}>Tracker</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(KIND_LABEL) as TrackerKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => {
                    setKind(k);
                    setConfig(k === "jira" ? { issueType: "Bug" } : {});
                  }}
                  className={`inline-flex h-9 items-center justify-center gap-1.5 border text-xs font-bold transition ${kind === k ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                >
                  <ProviderLogo kind={k} size={15} />
                  <span>{KIND_LABEL[k]}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <span>{KIND_GUIDE[kind].summary} </span>
          <a
            href={KIND_GUIDE[kind].docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-blue-600 hover:underline"
          >
            {KIND_GUIDE[kind].docsLabel} ↗
          </a>
        </div>

        {KIND_FIELDS[kind].map((field) => (
          <div key={field.key}>
            <label htmlFor={`tracker-${field.key}`} className={`${labelClass} flex items-center gap-1.5`}>
              <span>{field.label}</span>
              <FieldHelpTooltip text={field.hint} />
            </label>
            <input
              id={`tracker-${field.key}`}
              required={field.required !== false}
              value={config[field.key] ?? ""}
              onChange={(e) => setConfig((prev) => ({ ...prev, [field.key]: e.target.value }))}
              onBlur={(e) => {
                if (!field.normalize) return;
                const normalized = field.normalize(e.target.value);
                if (normalized !== e.target.value) {
                  setConfig((prev) => ({ ...prev, [field.key]: normalized }));
                }
              }}
              placeholder={field.placeholder}
              className={inputClass}
            />
            <p className="mt-1 text-[11px] text-slate-500">{field.hint}</p>
          </div>
        ))}

        <div>
          <label htmlFor="tracker-secret" className={`${labelClass} flex items-center gap-1.5`}>
            <span>{SECRET_LABEL[kind]}</span>
            <FieldHelpTooltip text={SECRET_HINT[kind]} />
          </label>
          <input
            id="tracker-secret"
            type="password"
            autoComplete="off"
            required={!initial}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={initial ? "Leave empty to keep the saved token" : ""}
            className={inputClass}
          />
          <p className="mt-1 text-[11px] text-slate-500">Stored encrypted. It is never shown again after saving.</p>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-9 border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="h-9 bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
            {saving ? "Saving..." : initial ? "Save changes" : "Add tracker"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
