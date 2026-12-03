// Pure sprint risk and coverage helpers. No AI here: every point is explainable from stored data.

export type RiskReason = { points: number; label: string };

export type SprintRisk = {
  score: number;
  level: "Low" | "Medium" | "High";
  reasons: RiskReason[];
};

export function computeSprintRisk(input: {
  openSevereBugs: number;
  totalTasks: number;
  completedTasks: number;
  isOnTrack: boolean | null;
  daysLeft: number | null;
}): SprintRisk {
  const reasons: RiskReason[] = [];
  const { openSevereBugs, totalTasks, completedTasks, isOnTrack, daysLeft } = input;
  const remaining = Math.max(0, totalTasks - completedTasks);

  if (openSevereBugs > 0) {
    reasons.push({ points: 30, label: `${openSevereBugs} critical/high bug(s) still open` });
  }

  if (totalTasks > 0 && remaining > 0) {
    const remainingShare = remaining / totalTasks;
    const points = Math.min(30, Math.round(remainingShare * 10) * 2);
    if (points > 0) reasons.push({ points, label: `${remaining} of ${totalTasks} task(s) not done` });
  }

  if (isOnTrack === false) {
    reasons.push({ points: 20, label: "Projected completion is after the sprint end date" });
  }

  if (daysLeft !== null && daysLeft < 3 && remaining > 0) {
    reasons.push({ points: 20, label: `Less than 3 days left with ${remaining} task(s) open` });
  }

  const score = Math.min(100, reasons.reduce((sum, r) => sum + r.points, 0));
  const level: SprintRisk["level"] = score >= 60 ? "High" : score >= 30 ? "Medium" : "Low";
  return { score, level, reasons };
}

// Only explicit references count: "TC-001" for test cases, "Task #12" / "Bug #7" for items.
export function parseExplicitRefs(text: string): { testCases: string[]; tasks: number[]; bugs: number[] } {
  const testCases = Array.from(new Set((text.match(/\bTC-\d+\b/gi) ?? []).map((t) => t.toUpperCase())));
  const tasks = Array.from(new Set(Array.from(text.matchAll(/\bTask\s*#(\d+)\b/gi)).map((m) => Number(m[1]))));
  const bugs = Array.from(new Set(Array.from(text.matchAll(/\bBug\s*#(\d+)\b/gi)).map((m) => Number(m[1]))));
  return { testCases, tasks, bugs };
}

