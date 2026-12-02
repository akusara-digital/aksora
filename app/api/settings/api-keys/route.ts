import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createApiKeyForUser, listApiKeysForUser, revokeApiKey, type ApiKeyScope } from "@/lib/api-keys";
import { moduleOrder } from "@/lib/modules";
import { getWorkspaceMembershipsForUser } from "@/lib/workspace-memberships";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const data = await listApiKeysForUser(user.id);
  return NextResponse.json({ data: JSON.parse(JSON.stringify(data)) });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null) as {
    name?: string;
    expiresInDays?: unknown;
    workspaceId?: unknown;
    allowedModules?: unknown;
    scope?: unknown;
  } | null;
  const name = String(body?.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  const expiresInDaysRaw = body?.expiresInDays;
  let expiresInDays: number | null | undefined;
  if (expiresInDaysRaw !== undefined && expiresInDaysRaw !== null) {
    if (typeof expiresInDaysRaw !== "number" || !Number.isInteger(expiresInDaysRaw) || expiresInDaysRaw < 1 || expiresInDaysRaw > 3650) {
      return NextResponse.json({ error: "expiresInDays must be an integer between 1 and 3650." }, { status: 400 });
    }
    expiresInDays = expiresInDaysRaw;
  }

  let workspaceId: number | null = null;
  if (body?.workspaceId !== undefined && body?.workspaceId !== null && body?.workspaceId !== "") {
    const parsedWsId = Number(body.workspaceId);
    if (!Number.isInteger(parsedWsId) || parsedWsId <= 0) {
      return NextResponse.json({ error: "workspaceId must be a valid positive integer." }, { status: 400 });
    }
    // An API key must only be scoped to a workspace the caller actually belongs
    // to - otherwise a user could mint a key granting access to another
    // workspace's data just by guessing/incrementing its integer id.
    const memberships = await getWorkspaceMembershipsForUser(user.id);
    const isMember = memberships.some((m) => Number(m.workspaceId) === parsedWsId);
    if (!isMember) {
      return NextResponse.json({ error: "You are not a member of the specified workspace." }, { status: 403 });
    }
    workspaceId = parsedWsId;
  } else if (user.activeWorkspaceId) {
    workspaceId = user.activeWorkspaceId;
  }

  let allowedModules: string[] = ["*"];
  if (Array.isArray(body?.allowedModules)) {
    const rawModules = body.allowedModules.map((m) => String(m).trim()).filter(Boolean);
    if (rawModules.length === 0 || rawModules.includes("*")) {
      allowedModules = ["*"];
    } else {
      const validModules = new Set<string>([...moduleOrder, "*"]);
      const invalid = rawModules.filter((m) => !validModules.has(m));
      if (invalid.length > 0) {
        return NextResponse.json({ error: `Invalid module(s): ${invalid.join(", ")}` }, { status: 400 });
      }
      allowedModules = rawModules;
    }
  }

  let scope: ApiKeyScope = "write";
  if (body?.scope !== undefined && body?.scope !== null) {
    if (body.scope !== "read" && body.scope !== "write") {
      return NextResponse.json({ error: "scope must be 'read' or 'write'." }, { status: 400 });
    }
    scope = body.scope;
  }

  try {
    const created = await createApiKeyForUser(user.id, name, expiresInDays, workspaceId, allowedModules, scope);
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (error) {
    console.error("API Key POST error:", error);
    const msg = error instanceof Error ? error.message : "Failed to create API key.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const body = await request.json().catch(() => null) as { id?: number | string } | null;
  const id = url.searchParams.get("id") ?? String(body?.id ?? "").trim();
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const revoked = await revokeApiKey(user.id, Number(id));
  if (!revoked) {
    return NextResponse.json({ error: "API key not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
