import { describe, expect, it } from "vitest";
import { computeSprintRisk, parseExplicitRefs } from "@/lib/sprint-risk";

describe("computeSprintRisk", () => {
  it("is Low when nothing is open and the sprint is on track", () => {
    const r = computeSprintRisk({ openSevereBugs: 0, totalTasks: 4, completedTasks: 4, isOnTrack: true, daysLeft: 10 });
    expect(r.score).toBe(0);
    expect(r.level).toBe("Low");
    expect(r.reasons).toEqual([]);
  });

  it("adds a reason for each signal and reaches High when they stack", () => {
    const r = computeSprintRisk({ openSevereBugs: 2, totalTasks: 10, completedTasks: 2, isOnTrack: false, daysLeft: 1 });
    const labels = r.reasons.map((x) => x.label).join(" | ");
    expect(labels).toContain("2 critical/high bug(s)");
    expect(labels).toContain("8 of 10 task(s) not done");
    expect(labels).toContain("after the sprint end");
    expect(labels).toContain("Less than 3 days");
    // 30 (bugs) + 16 (80% not done => 8 * 2) + 20 (off track) + 20 (days left) = 86
    expect(r.score).toBe(86);
    expect(r.level).toBe("High");
  });

  it("never exceeds 100", () => {
    const r = computeSprintRisk({ openSevereBugs: 9, totalTasks: 10, completedTasks: 0, isOnTrack: false, daysLeft: 0 });
    expect(r.score).toBeLessThanOrEqual(100);
  });
});

describe("parseExplicitRefs", () => {
  it("reads explicit TC, Task and Bug references", () => {
    const refs = parseExplicitRefs("Covers TC-001, tc-002 and Task #12 plus Bug #7");
    expect(refs.testCases).toEqual(["TC-001", "TC-002"]);
    expect(refs.tasks).toEqual([12]);
    expect(refs.bugs).toEqual([7]);
  });

  it("ignores free text that only mentions a feature name", () => {
    const refs = parseExplicitRefs("checkout login payment flow");
    expect(refs.testCases).toEqual([]);
    expect(refs.tasks).toEqual([]);
    expect(refs.bugs).toEqual([]);
  });

  it("does not treat a bare number as a reference", () => {
    const refs = parseExplicitRefs("see 12 and 7");
    expect(refs.tasks).toEqual([]);
    expect(refs.bugs).toEqual([]);
  });
});
