import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getAccessScope: vi.fn(),
  makePublicToken: vi.fn(() => "tok-test-123"),
  dbQuery: vi.fn(),
  dbRun: vi.fn(),
  loginSicmundus: vi.fn(),
  getSicmundusTasks: vi.fn(),
  getSicmundusEntries: vi.fn(),
  autoSyncWorkLogToSicmundus: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/lib/data-helpers", () => ({
  getAccessScope: mocks.getAccessScope,
  makePublicToken: mocks.makePublicToken,
}));

vi.mock("@/lib/db", () => ({
  db: {
    query: mocks.dbQuery,
    run: mocks.dbRun,
  },
}));

vi.mock("@/lib/sicmundus", () => ({
  loginSicmundus: mocks.loginSicmundus,
  getSicmundusTasks: mocks.getSicmundusTasks,
  getSicmundusEntries: mocks.getSicmundusEntries,
  autoSyncWorkLogToSicmundus: mocks.autoSyncWorkLogToSicmundus,
}));

import { POST } from "@/app/api/work-logs/sync-sicmundus/route";

describe("POST /api/work-logs/sync-sicmundus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: 1, name: "Wahyu" });
    mocks.getAccessScope.mockReturnValue({ company: "Wahyu Workspace", workspaceId: 3 });
    mocks.loginSicmundus.mockResolvedValue({
      token: "jwt-1",
      user: { id: "u-1", full_name: "Wahyu Priyono" },
    });
    mocks.getSicmundusTasks.mockResolvedValue([
      { id: "t-1", title: "VanApp Testing", project_name: "VANAPP", category: "Testing" },
    ]);
    mocks.autoSyncWorkLogToSicmundus.mockResolvedValue({ success: true, entryId: "entry-new" });
  });

  it("auto-prunes stale Aksora rows whose sicmundusEntryId no longer exists in Sicmundus", async () => {
    mocks.getSicmundusEntries.mockResolvedValue([
      { id: "entry-live", task_id: "t-1", subtask_id: "sub-1", duration_minutes: 420, start_time: "2026-12-10T02:00:00Z" },
    ]);
    mocks.dbQuery
      .mockResolvedValueOnce([{ id: 10, name: "VANAPP" }]) // workspace projects
      .mockResolvedValueOnce([
        { id: 8, sicmundusEntryId: "entry-stale", durationMinutes: 420 },
        { id: 221, sicmundusEntryId: "entry-live", durationMinutes: 420 },
      ])
      .mockResolvedValueOnce([]); // unsynced local rows

    const req = new Request("http://localhost/api/work-logs/sync-sicmundus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "u", password: "p" }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.newlyImported).toBe(0);
    expect(json.updatedCount).toBe(0);
    expect(json.prunedCount).toBe(1);
    expect(json.message).toContain("1 removed");
    expect(mocks.dbRun).toHaveBeenCalledWith(
      expect.stringContaining('SET "deletedAt" = CURRENT_TIMESTAMP'),
      [8, "Wahyu Workspace", 3],
    );
  });

  it("does not prune when Sicmundus returns an empty entry list", async () => {
    mocks.getSicmundusEntries.mockResolvedValue([]);
    mocks.dbQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 8, sicmundusEntryId: "entry-stale", durationMinutes: 420 }])
      .mockResolvedValueOnce([]); // unsynced local rows

    const req = new Request("http://localhost/api/work-logs/sync-sicmundus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "u", password: "p" }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.prunedCount).toBe(0);
    expect(mocks.dbRun).not.toHaveBeenCalled();
  });
});
