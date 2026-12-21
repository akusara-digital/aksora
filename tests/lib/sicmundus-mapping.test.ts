import { describe, expect, it } from "vitest";
import { matchSicmundusTaskForProject, type SicmundusTaskItem } from "@/lib/sicmundus";

const SAMPLE_TASKS: SicmundusTaskItem[] = [
  { id: "t-vanapp", title: "VanApp Testing", project_name: "Vanapp Revamp" },
  { id: "t-cdp", title: "CIMB CDP", project_name: "CDP Insider" },
  { id: "t-dpd", title: "Enhancement - DPD & SFTP", project_name: "CDP Insider" },
  { id: "t-aura", title: "AuraCheck", project_name: undefined },
  { id: "t-itaw", title: "Daily Checking Indonesia Travel", project_name: "Website Maintenance" },
];

describe("matchSicmundusTaskForProject", () => {
  it("maps all 5 canonical Aksora projects to their existing Sicmundus parent tasks", () => {
    expect(matchSicmundusTaskForProject(SAMPLE_TASKS, "VANAPP")?.id).toBe("t-vanapp");
    expect(matchSicmundusTaskForProject(SAMPLE_TASKS, "CIMB CDP")?.id).toBe("t-cdp");
    expect(matchSicmundusTaskForProject(SAMPLE_TASKS, "CIMB DPD")?.id).toBe("t-dpd");
    expect(matchSicmundusTaskForProject(SAMPLE_TASKS, "AURACHECK")?.id).toBe("t-aura");
    expect(matchSicmundusTaskForProject(SAMPLE_TASKS, "INDONESIA TRAVEL ASSET")?.id).toBe("t-itaw");
    expect(
      matchSicmundusTaskForProject(SAMPLE_TASKS, "INDONESIA TRAVEL ASSET (Website Maintenance)")?.id,
    ).toBe("t-itaw");
  });

  it("returns undefined for a brand-new project so auto-create triggers", () => {
    expect(matchSicmundusTaskForProject(SAMPLE_TASKS, "BRAND NEW PROJECT 2027")).toBeUndefined();
  });
});
