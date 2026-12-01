import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockGetCurrentUser = vi.fn();
const mockDbQuery = vi.fn();

vi.mock("@/lib/auth", () => ({
  getCurrentUser: (...args: unknown[]) => mockGetCurrentUser(...args),
}));

vi.mock("@/lib/db", () => ({
  db: {
    query: (...args: unknown[]) => mockDbQuery(...args),
  },
}));

import { GET } from "@/app/api/weekly-report/route";

describe("GET /api/weekly-report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 JSON when unauthenticated", async () => {
    mockGetCurrentUser.mockResolvedValueOnce(null);
    const req = new NextRequest("http://localhost:3001/api/weekly-report");
    const res = await GET(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });

  it("returns structured JSON report when queries succeed", async () => {
    mockGetCurrentUser.mockResolvedValueOnce({
      id: 1,
      role: "admin",
      company: "Akusara",
    });
    mockDbQuery.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3001/api/weekly-report?from=2026-12-01&to=2026-12-07");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.period).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(json.summary).toBeDefined();
    expect(Array.isArray(json.newBugs)).toBe(true);
  });

  it("returns clean 500 JSON when database throws", async () => {
    mockGetCurrentUser.mockResolvedValueOnce({
      id: 1,
      role: "admin",
      company: "Akusara",
    });
    mockDbQuery.mockRejectedValueOnce(new Error("DB error"));

    const req = new NextRequest("http://localhost:3001/api/weekly-report");
    const res = await GET(req);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe("Unable to load weekly report right now.");
  });
});
