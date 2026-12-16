"use client";

import { useState, useEffect } from "react";
import {
  CaretDown,
  CaretRight,
  CircleNotch,
  Tag,
  Plus,
} from "@phosphor-icons/react";
import { ProviderLogo, type ProviderKind } from "@/components/integrations/provider-logo";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { toast } from "@/components/ui/toast";
import { CustomSelect } from "@/components/ui/custom-select";
import { cn } from "@/lib/utils";
import { validateProjectSelection } from "@/lib/project-utils";
import { ProjectRequiredBanner } from "@/components/projects/project-required-banner";
import { BugCollapsibleDetails } from "./bug-collapsible-details";
import { buildJiraLabelOptions } from "./push-to-jira-modal";
import {
  saveFormDraft,
  getFormDraft,
  clearFormDraft,
  saveJiraScopeHistory,
  getRememberedJiraScope,
  getRememberedJiraEnv,
} from "@/lib/form-draft-cache";

export interface BugSubmitOptions {
  pushToJira?: boolean;
  jiraConfig?: {
    trackerId?: number;
    assignee?: string;
    assigneeName?: string;
    environment?: string;
    scope?: string;
    issueType?: string;
    evidence?: string;
    title?: string;
  };
}

interface StreamlinedBugFormProps {
  projectOptions?: Array<{ label: string; value: string }>;
  defaultProject?: string;
  selectedProject?: string;
  devOptions?: Array<{ label: string; value: string }>;
  initialData?: Record<string, unknown> | null;
  pending?: boolean;
  onCancel: () => void;
  onSubmit: (entry: Record<string, unknown>, options?: BugSubmitOptions | boolean) => void;
}

const SEVERITY_OPTIONS = [
  { value: "low", label: "Low", dot: "bg-slate-400", active: "bg-slate-100 text-slate-800 border-slate-300" },
  { value: "medium", label: "Med", dot: "bg-amber-400", active: "bg-amber-50 text-amber-800 border-amber-300" },
  { value: "high", label: "High", dot: "bg-orange-500", active: "bg-orange-50 text-orange-800 border-orange-300" },
  { value: "critical", label: "Crit", dot: "bg-rose-500", active: "bg-rose-50 text-rose-800 border-rose-300 ring-1 ring-rose-400/30" },
];

const PRIORITY_OPTIONS = ["P0", "P1", "P2", "P3"];
const BUG_TYPE_OPTIONS = ["Functional", "UI/UX", "Performance", "API", "Security", "Validation", "Compatibility"];

export function StreamlinedBugForm({
  projectOptions = [],
  defaultProject = "",
  selectedProject = "",
  devOptions = [],
  initialData = null,
  pending = false,
  onCancel,
  onSubmit,
}: StreamlinedBugFormProps) {
  const [project, setProject] = useState(
    () => selectedProject || String(initialData?.project || defaultProject || projectOptions[0]?.value || ""),
  );

  // Sync if selectedProject prop changes from modal header
  useEffect(() => {
    if (selectedProject) {
      setProject(selectedProject);
    }
  }, [selectedProject]);

  const [title, setTitle] = useState(() => String(initialData?.title || ""));
  const [severity, setSeverity] = useState(() => String(initialData?.severity || "medium").toLowerCase());
  const [priority, setPriority] = useState(() => String(initialData?.priority || "P3").toUpperCase());
  const [bugType, setBugType] = useState(() => String(initialData?.bugType || "Functional"));
  const [stepsToReproduce, setStepsToReproduce] = useState(() => String(initialData?.stepsToReproduce || ""));
  const [expectedResult, setExpectedResult] = useState(() => String(initialData?.expectedResult || ""));
  const [actualResult, setActualResult] = useState(() => String(initialData?.actualResult || ""));

  // Warning only (never blocks saving): wording that clashes with the chosen severity.
  const severityMismatch = (() => {
    const text = `${title} ${stepsToReproduce} ${actualResult} ${expectedResult}`.toLowerCase();
    if (!text.trim()) return null;
    const severe = /\b(crash|data loss|security|blocker|cannot login|can't login|500|down|payment failed)\b/.test(text);
    const cosmetic = /\b(typo|spelling|alignment|colou?r|padding|margin|font|cosmetic)\b/.test(text);
    if (severity === "low" && severe) return "This sounds severe (crash, data loss, security or outage). Consider raising severity.";
    if (severity === "critical" && !severe && cosmetic) return "This sounds cosmetic. Critical may be too high.";
    return null;
  })();

  // Jira Integration state
  const [jiraTracker, setJiraTracker] = useState<{ id: number; name: string; kind: string } | null>(null);

  // Optional collapsible details (auto-hidden by default in both New and Edit)
  const [showOptional, setShowOptional] = useState(false);
  const [suggestedDev, setSuggestedDev] = useState(() => String(initialData?.suggestedDev || ""));
  const [moduleName, setModuleName] = useState(() => String(initialData?.module || ""));
  const [preconditions, setPreconditions] = useState(() => String(initialData?.preconditions || ""));
  const [evidence, setEvidence] = useState(() => String(initialData?.evidence || ""));
  const [relatedItems, setRelatedItems] = useState(() => String(initialData?.relatedItems || ""));
  const [jiraLabels, setJiraLabels] = useState<string[]>([]);
  const [jiraEnv, setJiraEnv] = useState(() =>
    (!initialData?.id ? getRememberedJiraEnv(selectedProject || String(initialData?.project || defaultProject || "")) : "") || "Development",
  );
  const [jiraScope, setJiraScope] = useState(() => {
    const initialScope = String(initialData?.suggestedScope || "").trim();
    if (initialScope) return initialScope;
    if (initialData?.id) return "";
    return getRememberedJiraScope(
      selectedProject || String(initialData?.project || defaultProject || ""),
      String(initialData?.module || ""),
    );
  });
  const [jiraIssueTypes, setJiraIssueTypes] = useState<string[]>([]);
  const [jiraWorkType, setJiraWorkType] = useState(() => String(initialData?.workType || ""));

  useEffect(() => {
    let active = true;
    fetch("/api/issue-trackers")
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        const trackers = (json.data as Array<{ id: number; name: string; kind: string; enabled: boolean }>) || [];
        const activeTracker = trackers.find((t) => t.kind === "jira" && t.enabled) || trackers.find((t) => t.enabled);
        setJiraTracker(activeTracker ? { id: activeTracker.id, name: activeTracker.name, kind: activeTracker.kind } : null);
        if (activeTracker) {
          fetch(`/api/issue-trackers/jira/labels?trackerId=${activeTracker.id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((lj) => {
              if (!active || !Array.isArray(lj?.data)) return;
              const labels = lj.data as string[];
              setJiraLabels(labels);
              const { scopeOptions } = buildJiraLabelOptions(labels);
              setJiraScope((prev) => {
                if (!prev) return prev;
                const matched = scopeOptions.find((o) => o.value.toLowerCase() === prev.toLowerCase());
                return matched ? matched.value : prev;
              });
            })
            .catch(() => {});
          fetch(`/api/issue-trackers/jira/issue-types?trackerId=${activeTracker.id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((ij) => {
              if (!active || !Array.isArray(ij?.data)) return;
              setJiraIssueTypes(ij.data);
              setJiraWorkType((prev) => prev || String(ij.defaultIssueType || ij.data[0] || "Bug"));
            })
            .catch(() => {});
          if (activeTracker.kind === "jira" && isEditing && initialData?.id && initialData?.externalTicket) {
            fetch(`/api/bugs/${initialData.id}/ticket`)
              .then((r) => (r.ok ? r.json() : null))
              .then((tj) => {
                if (!active || !tj?.data) return;
                if (tj.data.issueType) setJiraWorkType(String(tj.data.issueType));
                if (Array.isArray(tj.data.labels)) {
                  const labels = tj.data.labels as string[];
                  const envMatch = labels.find((l) => /^(dev|development|staging|stage|uat|prod|production|qa|local|sandbox)$/i.test(l));
                  if (envMatch) setJiraEnv(envMatch);
                  const scopeMatch = labels.find((l) => l.toLowerCase() !== (envMatch || "").toLowerCase());
                  if (scopeMatch) setJiraScope(scopeMatch);
                }
              })
              .catch(() => {});
          }
        }
      })
      .catch(() => {
        if (active) setJiraTracker(null);
      });
    return () => {
      active = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync initialData changes (e.g. when switched from AI draft)
  useEffect(() => {
    if (initialData) {
      if (initialData.title !== undefined) setTitle(String(initialData.title || ""));
      if (initialData.project) setProject(String(initialData.project));
      if (initialData.severity) setSeverity(String(initialData.severity).toLowerCase());
      if (initialData.priority) setPriority(String(initialData.priority).toUpperCase());
      if (initialData.bugType) setBugType(String(initialData.bugType));
      if (initialData.workType) setJiraWorkType(String(initialData.workType));
      if (initialData.suggestedScope) {
        setJiraScope(String(initialData.suggestedScope));
      } else if (!initialData.id) {
        const remembered = getRememberedJiraScope(
          String(initialData.project || selectedProject || project),
          String(initialData.module || ""),
        );
        if (remembered) setJiraScope(remembered);
      }
      if (initialData.stepsToReproduce !== undefined) setStepsToReproduce(String(initialData.stepsToReproduce || ""));
      if (initialData.expectedResult !== undefined) setExpectedResult(String(initialData.expectedResult || ""));
      if (initialData.actualResult !== undefined) setActualResult(String(initialData.actualResult || ""));
      if (initialData.suggestedDev !== undefined) setSuggestedDev(String(initialData.suggestedDev || ""));
      if (initialData.module !== undefined) setModuleName(String(initialData.module || ""));
      if (initialData.preconditions !== undefined) setPreconditions(String(initialData.preconditions || ""));
      if (initialData.evidence !== undefined) setEvidence(String(initialData.evidence || ""));
      if (initialData.relatedItems !== undefined) setRelatedItems(String(initialData.relatedItems || ""));

      if (
        initialData.evidence ||
        initialData.module ||
        initialData.preconditions ||
        initialData.suggestedDev ||
        initialData.suggestedScope ||
        initialData.relatedItems
      ) {
        setShowOptional(true);
      }
    } else {
      const draft = getFormDraft<{
        title?: string;
        project?: string;
        severity?: string;
        priority?: string;
        bugType?: string;
        stepsToReproduce?: string;
        expectedResult?: string;
        actualResult?: string;
        suggestedDev?: string;
        moduleName?: string;
        preconditions?: string;
        evidence?: string;
        relatedItems?: string;
      }>("bug_manual");
      if (draft) {
        if (draft.title) setTitle(draft.title);
        if (draft.project) setProject(draft.project);
        if (draft.severity) setSeverity(draft.severity);
        if (draft.priority) setPriority(draft.priority);
        if (draft.bugType) setBugType(draft.bugType);
        if (draft.stepsToReproduce) setStepsToReproduce(draft.stepsToReproduce);
        if (draft.expectedResult) setExpectedResult(draft.expectedResult);
        if (draft.actualResult) setActualResult(draft.actualResult);
        if (draft.suggestedDev) setSuggestedDev(draft.suggestedDev);
        if (draft.moduleName) setModuleName(draft.moduleName);
        if (draft.preconditions) setPreconditions(draft.preconditions);
        if (draft.evidence) setEvidence(draft.evidence);
        if (draft.relatedItems) setRelatedItems(draft.relatedItems);
        if (draft.evidence || draft.moduleName || draft.preconditions || draft.suggestedDev || draft.relatedItems) {
          setShowOptional(true);
        }
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData]);

  // Auto-save draft on input
  useEffect(() => {
    if (initialData?.id) return;
    const timer = setTimeout(() => {
      saveFormDraft("bug_manual", {
        title,
        project,
        severity,
        priority,
        bugType,
        stepsToReproduce,
        expectedResult,
        actualResult,
        suggestedDev,
        moduleName,
        preconditions,
        evidence,
        relatedItems,
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [
    title,
    project,
    severity,
    priority,
    bugType,
    stepsToReproduce,
    expectedResult,
    actualResult,
    suggestedDev,
    moduleName,
    preconditions,
    evidence,
    relatedItems,
    initialData?.id,
  ]);

  const triggerSubmit = () => {
    const effectiveProject = selectedProject || project;
    const projectValidation = validateProjectSelection(effectiveProject, projectOptions);
    if (!projectValidation.valid) {
      toast(projectValidation.message, "error");
      return;
    }
    const cleanTitle = title.replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
    if (!cleanTitle) {
      toast("Please enter a Bug Title.", "error");
      return;
    }

    const payload: Record<string, unknown> = {
      project: effectiveProject.trim(),
      title: cleanTitle,
      severity,
      priority,
      bugType,
      stepsToReproduce: stepsToReproduce.trim(),
      expectedResult: expectedResult.trim(),
      actualResult: actualResult.trim(),
      status: String(initialData?.status || "open"),
    };

    if (isEditing || suggestedDev.trim()) payload.suggestedDev = suggestedDev.trim();
    if (isEditing || moduleName.trim()) payload.module = moduleName.trim();
    if (isEditing || preconditions.trim()) payload.preconditions = preconditions.trim();
    if (isEditing || evidence.trim()) payload.evidence = evidence.trim();
    if (isEditing || relatedItems.trim()) payload.relatedItems = relatedItems.trim();

    saveJiraScopeHistory({
      project: effectiveProject,
      module: moduleName,
      scope: jiraScope,
      environment: jiraEnv,
    });
    clearFormDraft("bug_manual");
    onSubmit(payload, {
      pushToJira: false,
      jiraConfig: isEditing && initialData?.externalTicket
        ? {
            trackerId: jiraTracker?.id,
            environment: jiraEnv,
            scope: jiraScope,
            issueType: jiraWorkType || undefined,
            evidence: evidence.trim(),
            title: cleanTitle,
          }
        : undefined,
    });
  };

  const handlePushToJiraClick = (e: React.MouseEvent) => {
    e.preventDefault();
    const effectiveProject = selectedProject || project;
    if (!validateProjectSelection(effectiveProject)) {
      toast("Please specify a project before proceeding. Create a project first if none exist.", "warning");
      return;
    }
    const cleanTitle = title.replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
    if (!cleanTitle) {
      toast("Bug title is required.", "warning");
      return;
    }

    const payload: Record<string, unknown> = {
      project: effectiveProject.trim(),
      title: cleanTitle,
      severity,
      priority,
      bugType,
      stepsToReproduce: stepsToReproduce.trim(),
      expectedResult: expectedResult.trim(),
      actualResult: actualResult.trim(),
      status: String(initialData?.status || "open"),
    };

    if (suggestedDev.trim()) payload.suggestedDev = suggestedDev.trim();
    if (moduleName.trim()) payload.module = moduleName.trim();
    if (preconditions.trim()) payload.preconditions = preconditions.trim();
    if (evidence.trim()) payload.evidence = evidence.trim();
    if (relatedItems.trim()) payload.relatedItems = relatedItems.trim();

    saveJiraScopeHistory({
      project: effectiveProject,
      module: moduleName,
      scope: jiraScope,
      environment: jiraEnv,
    });
    clearFormDraft("bug_manual");
    onSubmit(payload, {
      pushToJira: true,
      jiraConfig: {
        trackerId: jiraTracker?.id,
        assignee: suggestedDev.trim(),
        assigneeName: suggestedDev.trim(),
        environment: jiraEnv,
        scope: jiraScope,
        issueType: jiraWorkType || undefined,
      },
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerSubmit();
  };

  // Keyboard shortcut Ctrl+Enter / Cmd+Enter
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (!pending) {
          triggerSubmit();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  const isEditing = Boolean(initialData?.id);
  const showProjectInBody = !selectedProject && projectOptions.length > 0;

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col justify-between min-h-[480px] sm:min-h-[510px] p-4 sm:p-5 text-xs text-slate-800"
    >
      <div className="space-y-3.5">
        {/* Project Validation Banner */}
        <ProjectRequiredBanner
          hasProjects={projectOptions.length > 0}
          selectedProject={selectedProject || project}
        />

        {/* Row 0 (Fallback only if project not selected in header) */}
        {showProjectInBody && (
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
              Project <span className="text-rose-500">*</span>
            </label>
            <CustomSelect
              value={project}
              onChange={setProject}
              options={projectOptions}
              placeholder="Select Project..."
              className="h-9 w-full rounded-none py-1.5"
            />
          </div>
        )}

        {/* Row 1: BUG TITLE */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
            Bug Title <span className="text-rose-500">*</span>
          </label>
          <AutoResizeTextarea
            rows={1}
            minHeight={36}
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Checkout button unresponsive on mobile Safari"
            className="w-full rounded-none border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
          />
        </div>

        {/* Row 2: SEVERITY, PRIORITY, BUG TYPE, & WORK TYPE */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          {/* Severity */}
          <div className={jiraTracker && jiraIssueTypes.length > 0 ? "sm:col-span-4" : "sm:col-span-5"}>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Severity
            </span>
            {severityMismatch && (
              <p className="text-[11px] text-amber-700">{severityMismatch}</p>
            )}
            <div className="grid grid-cols-4 gap-1">
              {SEVERITY_OPTIONS.map((opt) => {
                const isSelected = severity === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSeverity(opt.value)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-semibold transition cursor-pointer",
                      isSelected
                        ? opt.active
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", opt.dot)} />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Priority */}
          <div className={jiraTracker && jiraIssueTypes.length > 0 ? "sm:col-span-3" : "sm:col-span-4"}>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Priority
            </span>
            <div className="grid grid-cols-4 gap-1">
              {PRIORITY_OPTIONS.map((p) => {
                const isSelected = priority === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={cn(
                      "rounded-md border py-1.5 text-center text-[11px] font-bold transition cursor-pointer",
                      isSelected
                        ? "border-blue-400 bg-blue-50 text-blue-700 shadow-2xs"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                    )}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bug Type */}
          <div className={jiraTracker && jiraIssueTypes.length > 0 ? "sm:col-span-2" : "sm:col-span-3"}>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Bug Type
            </span>
            <CustomSelect
              value={bugType}
              onChange={setBugType}
              options={BUG_TYPE_OPTIONS.map((type) => ({ value: type, label: type }))}
              className="h-8.5 rounded-md py-1 text-xs"
            />
          </div>

          {/* Work Type (Jira / Issue Tracker) */}
          {jiraTracker && jiraIssueTypes.length > 0 && (
            <div className="sm:col-span-3">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Work Type ({jiraTracker.kind === "github" ? "GitHub" : jiraTracker.kind.charAt(0).toUpperCase() + jiraTracker.kind.slice(1)})
              </span>
              <CustomSelect
                value={jiraWorkType}
                onChange={setJiraWorkType}
                options={jiraIssueTypes.map((it) => ({ value: it, label: it }))}
                className="h-8.5 rounded-md py-1 text-xs"
              />
            </div>
          )}
        </div>

        {/* Row 3: DESCRIPTION & ACCEPTANCE CRITERIA */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
            Description
          </label>
          <AutoResizeTextarea
            value={stepsToReproduce}
            onChange={(e) => setStepsToReproduce(e.target.value)}
            rows={4}
            placeholder="Steps to reproduce, environment, or expected vs actual behavior..."
            className="w-full rounded-none border border-slate-200 bg-white p-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 leading-relaxed font-sans"
          />
        </div>

        {/* Row 4: ACTUAL & EXPECTED RESULT (Side by Side) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
          <div className="flex flex-col">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
              Actual Result
            </label>
            <AutoResizeTextarea
              syncGroup="bug-expected-actual"
              value={actualResult}
              onChange={(e) => setActualResult(e.target.value)}
              rows={2}
              placeholder="Page crashes with 500 error toast"
              className="w-full rounded-none border border-slate-200 bg-white p-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 leading-relaxed"
            />
          </div>

          <div className="flex flex-col">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
              Expected Result
            </label>
            <AutoResizeTextarea
              syncGroup="bug-expected-actual"
              value={expectedResult}
              onChange={(e) => setExpectedResult(e.target.value)}
              rows={2}
              placeholder="Order placed with confirmation screen"
              className="w-full rounded-none border border-slate-200 bg-white p-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 leading-relaxed"
            />
          </div>
        </div>

        {/* Row 5: Collapsible Section: Additional Details */}
        <div className="rounded-none border border-slate-200 bg-white overflow-hidden shadow-2xs">
          <button
            type="button"
            onClick={() => setShowOptional(!showOptional)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Tag size={14} weight="bold" className="text-slate-400" />
              <span>Additional details (Assignee, Module, Evidence)</span>
            </span>
            {showOptional ? <CaretDown size={14} weight="bold" /> : <CaretRight size={14} weight="bold" />}
          </button>

          {showOptional && (
            <div className="border-t border-slate-100 p-3.5 bg-slate-50/50">
              <BugCollapsibleDetails
                devOptions={devOptions}
                suggestedDev={suggestedDev}
                setSuggestedDev={setSuggestedDev}
                moduleName={moduleName}
                setModuleName={setModuleName}
                evidence={evidence}
                setEvidence={setEvidence}
                preconditions={preconditions}
                setPreconditions={setPreconditions}
                relatedItems={relatedItems}
                setRelatedItems={setRelatedItems}
                trackerConnected={Boolean(jiraTracker)}
                trackerKind={jiraTracker?.kind}
                environment={jiraEnv}
                setEnvironment={(val) => {
                  setJiraEnv(val);
                  saveJiraScopeHistory({ project: selectedProject || project, module: moduleName, environment: val });
                }}
                scopeLabel={jiraScope}
                setScopeLabel={(val) => {
                  setJiraScope(val);
                  if (val) {
                    saveJiraScopeHistory({ project: selectedProject || project, module: moduleName, scope: val });
                  }
                }}
                workType={jiraWorkType}
                setWorkType={setJiraWorkType}
                environmentOptions={buildJiraLabelOptions(jiraLabels).environmentOptions}
                scopeOptions={buildJiraLabelOptions(jiraLabels).scopeOptions}
                workTypeOptions={jiraIssueTypes.map((wt) => ({ label: wt, value: wt }))}
              />
            </div>
          )}
        </div>
      </div>

      {/* Footer Controls */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3.5">
        {!isEditing && (title.trim() || stepsToReproduce.trim()) ? (
          <button
            type="button"
            onClick={() => {
              setTitle("");
              setStepsToReproduce("");
              setExpectedResult("");
              setActualResult("");
              setSuggestedDev("");
              setModuleName("");
              setPreconditions("");
              setEvidence("");
              setRelatedItems("");
              clearFormDraft("bug_manual");
              toast("Draft cleared", "info");
            }}
            className="text-xs text-slate-400 hover:text-rose-600 transition underline cursor-pointer"
          >
            Clear draft
          </button>
        ) : (
          <div />
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          {!isEditing && jiraTracker && (
            <button
              type="button"
              onClick={handlePushToJiraClick}
              disabled={pending}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition cursor-pointer disabled:cursor-default disabled:opacity-60"
              title={`Save bug in Aksora and push directly to ${jiraTracker.kind === "github" ? "GitHub" : jiraTracker.kind.charAt(0).toUpperCase() + jiraTracker.kind.slice(1)}`}
            >
              {pending ? (
                <>
                  <CircleNotch size={13} className="animate-spin text-white" />
                  <span>Pushing...</span>
                </>
              ) : (
                <>
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-xs bg-white">
                    <ProviderLogo kind={(jiraTracker.kind as ProviderKind) || "jira"} size={12} />
                  </span>
                  <span>Push to {jiraTracker.kind === "github" ? "GitHub" : jiraTracker.kind.charAt(0).toUpperCase() + jiraTracker.kind.slice(1)}</span>
                </>
              )}
            </button>
          )}
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700 transition cursor-pointer disabled:cursor-default disabled:opacity-60"
          >
            {pending ? (
              <>
                <CircleNotch size={13} className="animate-spin text-white" />
                <span>{isEditing ? "Saving..." : "Creating..."}</span>
              </>
            ) : isEditing ? (
              <span>Save Changes</span>
            ) : (
              <>
                <Plus size={13} weight="bold" />
                <span>Create Bug</span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
