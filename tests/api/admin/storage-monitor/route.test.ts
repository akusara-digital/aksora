import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getDbHealthInfo: vi.fn(),
  dbQuery: vi.fn(),
  dbGet: vi.fn(),
  blobList: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/lib/db", () => ({
  getDbHealthInfo: mocks.getDbHealthInfo,
  db: {
    query: mocks.dbQuery,
    get: mocks.dbGet,
  },
}));

vi.mock("@vercel/blob", () => ({
  list: mocks.blobList,
}));

import { GET } from "@/app/api/admin/storage-monitor/route";
import { POST as PURGE_POST } from "@/app/api/admin/storage-monitor/purge/route";

describe("GET /api/admin/storage-monitor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  it("returns 401 when unauthenticated", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("returns 403 for any user other than contact.akusaradigital@gmail.com (even superadmin)", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 2,
      email: "other.admin@akusaradigital.com",
      role: "superadmin",
      company: "Akusara",
    });
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it("returns 200 with database, blob, and runtime metrics for contact.akusaradigital@gmail.com", async () => {
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test";
    mocks.getCurrentUser.mockResolvedValue({
      id: 1,
      email: "Contact.AkusaraDigital@gmail.com",
      role: "superadmin",
      company: "",
    });
    mocks.getDbHealthInfo.mockResolvedValue({
      conn: { total: 2, idle: 2, waiting: 0, max: 10 },
      storage: {
        usedBytes: 12 * 1024 * 1024,
        formatted: "12 MB",
        limitBytes: 512 * 1024 * 1024,
        percentUsed: 2.34,
        remainingMb: 500,
        status: "ok",
      },
      tables: { Bug: 40 },
    });
    mocks.dbQuery.mockResolvedValue([
      { name: "Bug", bytes: "204800", formatted: "200 kB", rows: "40" },
    ]);
    mocks.dbGet.mockResolvedValue({ c: 5 });
    mocks.blobList.mockResolvedValue({
      blobs: [{ size: 1024 }, { size: 2048 }],
      hasMore: false,
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.database.storage.formatted).toBe("12 MB");
    expect(json.data.database.topTables[0].name).toBe("Bug");
    expect(json.data.blob.configured).toBe(true);
    expect(json.data.blob.objectCount).toBe(2);
    expect(json.data.blob.usedBytes).toBe(3072);
    expect(json.data.totals.bugs).toBe(5);
    expect(Array.isArray(json.data.envChecks)).toBe(true);
  });
});

describe("POST /api/admin/storage-monitor/purge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for non-owner email", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 2,
      email: "admin@akusaradigital.com",
      role: "superadmin",
      company: "",
    });
    const res = await PURGE_POST();
    expect(res.status).toBe(403);
  });

  it("purges expired soft-deleted rows for platform owner", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 1,
      email: "contact.akusaradigital@gmail.com",
      role: "superadmin",
      company: "",
    });
    mocks.dbQuery.mockResolvedValue([{ id: 10 }, { id: 11 }]);
    const res = await PURGE_POST();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.totalDeleted).toBe(10);
  });
});
