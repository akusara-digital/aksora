import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  authEnabled,
  createSessionToken,
  createTempMfaToken,
  registerUser,
  sessionCookieName,
  sessionCookieOptions,
  SESSION_DURATION,
} from "@/lib/auth";
import { getInviteByToken, markInviteAccepted } from "@/lib/invites";
import { isInviteRole, normalizeRole } from "@/lib/roles";
import { checkCompanyUserLimit } from "@/lib/plan-limits";
import { rateLimitKey, isRateLimited, recordFailedAttempt, clearRateLimit, getClientIp } from "@/lib/rate-limit";
import { ensureWorkspaceForUser, ensureWorkspaceMembership } from "@/lib/workspace-memberships";
import { verifyTurnstile } from "@/lib/turnstile";

function getGoogleClientId(): string {
  return (process.env.GOOGLE_CLIENT_ID || "").trim();
}
const TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo";

type GoogleTokenInfo = {
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  aud?: string;
  exp?: string;
};

type UserRow = { id: number; uuid?: string; name: string; email: string; role: string; company: string; avatar: string; activeWorkspaceId?: number | null; mfaEnabled: number };

// Verify the Google ID token via Google's tokeninfo endpoint.
// Returns decoded claims, or null when invalid/expired/not-for-us.
async function verifyGoogleToken(credential: string): Promise<GoogleTokenInfo | null> {
  if (!credential) return null;

  const googleClientId = getGoogleClientId();

  // Local development shortcut when origin is localhost:3001 or testing
  if (process.env.NODE_ENV !== "production" && credential.startsWith("dev_gmail:")) {
    const email = credential.replace("dev_gmail:", "").trim().toLowerCase();
    if (email.includes("@")) {
      return {
        email,
        email_verified: true,
        name: email.split("@")[0],
        picture: "",
        aud: googleClientId,
        exp: String(Math.floor(Date.now() / 1000) + 3600),
      };
    }
  }

  if (!googleClientId) return null;
  try {
    const url = new URL(TOKENINFO_URL);
    url.searchParams.set("id_token", credential);
    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) return null;
    const info = (await res.json()) as GoogleTokenInfo;
    if (!info || info.aud !== googleClientId) return null;
    if (String(info.email_verified) !== "true") return null;
    if (info.exp && Number(info.exp) * 1000 < Date.now()) return null;
    return info;
  } catch {
    return null;
  }
}

function respondWithToken(token: string, role: string, company: string) {
  const response = NextResponse.json({ ok: true, role, company });
  response.cookies.set(sessionCookieName(), token, sessionCookieOptions());
  return response;
}

async function findUserByEmail(email: string) {
  return db.get<UserRow>(
    `SELECT u."id", u."uuid", u."name", u."email", u."role", u."company", u."avatar", u."mfaEnabled", COALESCE(u."activeWorkspaceId", w."id") AS "activeWorkspaceId"
     FROM "User" u
     LEFT JOIN "Workspace" w ON w."name" = u."company"
     WHERE u."email" = ?`,
    [email],
  );
}

async function updateUserProfile(id: number, name: string, avatar: string) {
  try {
    await db.run(
      'UPDATE "User" SET "name" = COALESCE(NULLIF(?, \'\'), "name"), "avatar" = COALESCE(NULLIF(?, \'\'), "avatar"), "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)',
      [name, avatar, id],
    );
  } catch { /* non-critical */ }
}

export async function POST(request: NextRequest) {
  if (!authEnabled()) {
    return NextResponse.json({ error: "Auth is not configured." }, { status: 500 });
  }
  if (!getGoogleClientId()) {
    return NextResponse.json({ error: "Google sign-in is not configured." }, { status: 500 });
  }

  try {
    const body = (await request.json().catch(() => null)) as { credential?: string; inviteToken?: string; turnstileToken?: string } | null;
    const credential = body?.credential?.trim() || "";
    const inviteToken = body?.inviteToken?.trim() || "";
    const turnstileToken = body?.turnstileToken?.trim() || "";

    if (!credential) {
      return NextResponse.json({ error: "Google credential is required." }, { status: 400 });
    }

    // Key by IP alone: the credential is a fresh Google-issued JWT on every
    // attempt (legitimate or forged), so including any slice of it in the
    // key would put each attempt in its own fresh bucket and make the rate
    // limit a no-op.
    const ip = getClientIp(request);
    if (turnstileToken && !(await verifyTurnstile(turnstileToken, ip))) {
      return NextResponse.json({ error: "Security verification failed. Please refresh and try again." }, { status: 400 });
    }
    const key = rateLimitKey(ip, "google-signin");
    const { limited, retryAfterSeconds } = await isRateLimited(key);
    if (limited) {
      return NextResponse.json(
        { error: `Too many attempts. Try again in ${retryAfterSeconds} seconds.` },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
      );
    }

    const info = await verifyGoogleToken(credential);
    if (!info) {
      await recordFailedAttempt(key);
      return NextResponse.json({ error: "Google sign-in failed. Please try again." }, { status: 401 });
    }

    const email = (info.email || "").trim().toLowerCase();
    if (!email) {
      return NextResponse.json({ error: "Google account has no email." }, { status: 400 });
    }

    const name = (info.name || "").trim() || email.split("@")[0];
    const avatar = info.picture || "";

    // Existing user → log them in (password untouched; they can still sign in with password).
    const existing = await findUserByEmail(email);
    const invite = inviteToken ? await getInviteByToken(inviteToken) : null;

    if (inviteToken && (!invite || invite.status !== "pending")) {
      await recordFailedAttempt(key);
      return NextResponse.json({ error: "Invite is invalid or already used." }, { status: 400 });
    }
    if (invite && !isInviteRole(invite.role)) {
      return NextResponse.json({ error: "Invite role is not allowed." }, { status: 400 });
    }

    const inviteCompany = String(invite?.company ?? "").trim();
    if (invite && inviteCompany) {
      const limitCheck = await checkCompanyUserLimit(inviteCompany);
      if (!limitCheck.allowed) {
        return NextResponse.json({
          error: "USER_LIMIT_REACHED",
          current: limitCheck.current,
          max: limitCheck.max,
          plan: limitCheck.plan,
        }, { status: 403 });
      }
    }

    if (existing) {
      clearRateLimit(key);
      const nextRole = invite ? normalizeRole(invite.role) : normalizeRole(existing.role);
      let nextCompany = invite ? inviteCompany : (existing.company || "");
      let activeWsId = existing.activeWorkspaceId ?? null;

      // Ensure user has uuid
      let existingUuid = existing.uuid;
      if (!existingUuid) {
        const { randomUUID } = await import("crypto");
        existingUuid = randomUUID();
        try {
          await db.run('UPDATE "User" SET "uuid" = ? WHERE "id" = CAST(? AS INTEGER)', [existingUuid, existing.id]);
        } catch { /* ignore non-critical */ }
      }

      if (invite) {
        await db.run(
          'UPDATE "User" SET "company" = ?, "role" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = CAST(? AS INTEGER)',
          [nextCompany, nextRole, existing.id],
        );
        const updated = await findUserByEmail(email);
        if (updated) {
          if (invite.workspaceId) {
            await ensureWorkspaceMembership(invite.workspaceId, updated.id, nextRole);
            activeWsId = invite.workspaceId;
          } else {
            const ws = await ensureWorkspaceForUser(nextCompany, updated.id, nextRole);
            if (ws) activeWsId = ws.id;
          }
          if ((invite as { projectId?: number | null }).projectId) {
            const { addProjectMember } = await import("@/lib/project-members");
            await addProjectMember(
              Number((invite as { projectId: number }).projectId),
              updated.id,
              nextRole,
              activeWsId,
            );
          }
          await markInviteAccepted(inviteToken, email);
        }
      } else {
        const { ensurePersonalWorkspaceForUser } = await import("@/lib/workspace-memberships");
        const personalWs = await ensurePersonalWorkspaceForUser(existing.id, name, email, existing.company);
        if (personalWs) {
          activeWsId = personalWs.id;
          nextCompany = personalWs.name;
        }
      }

      // An account with MFA enabled must still complete TOTP verification -
      // Google sign-in proves the Google account, not possession of the
      // user's second factor. Hand back a tempToken for /api/auth/verify-mfa
      // instead of issuing a full session, same as the password login flow.
      if (existing.mfaEnabled) {
        const tempToken = await createTempMfaToken(existing.id);
        return NextResponse.json({ requiresMfa: true, tempToken });
      }

      const token = await createSessionToken(email, {
        id: existing.id,
        uuid: existingUuid,
        name,
        role: nextRole,
        company: nextCompany,
        activeWorkspaceId: activeWsId,
      }, SESSION_DURATION);
      await updateUserProfile(existing.id, name, avatar);
      return respondWithToken(token, nextRole, nextCompany);
    }

    // New email → create an account (own workspace) unless an invite token is present.
    const createdRole = invite ? normalizeRole(invite.role) : "admin";
    const result = await registerUser(email, "", name, createdRole, String(invite?.company ?? ""));
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    if (invite) {
      const consume = await markInviteAccepted(inviteToken, email);
      if ("error" in consume) {
        return NextResponse.json({ error: consume.error }, { status: 400 });
      }
    }

    const user = await findUserByEmail(email);
    if (!user) {
      return NextResponse.json({ error: "Account creation failed." }, { status: 500 });
    }

    let activeWsId = user.activeWorkspaceId ?? null;
    let effectiveWsCompany = user.company || "";
    if (invite?.workspaceId) {
      await ensureWorkspaceMembership(invite.workspaceId, user.id, normalizeRole(user.role));
      activeWsId = invite.workspaceId;
    } else {
      const { ensurePersonalWorkspaceForUser } = await import("@/lib/workspace-memberships");
      const personalWs = await ensurePersonalWorkspaceForUser(user.id, name, email);
      if (personalWs) {
        activeWsId = personalWs.id;
        effectiveWsCompany = personalWs.name;
      }
    }

    if (invite && (invite as { projectId?: number | null }).projectId) {
      const { addProjectMember } = await import("@/lib/project-members");
      await addProjectMember(
        Number((invite as { projectId: number }).projectId),
        user.id,
        normalizeRole(user.role),
        activeWsId,
      );
    }

    const token = await createSessionToken(email, {
      id: user.id,
      uuid: user.uuid,
      name,
      role: normalizeRole(user.role),
      company: effectiveWsCompany,
      activeWorkspaceId: activeWsId,
    }, SESSION_DURATION);

    return respondWithToken(token, user.role, user.company || "");
  } catch (error) {
    console.error("Google Sign-In Error:", error);
    return NextResponse.json({ error: "Google sign-in failed. Check server logs." }, { status: 500 });
  }
}
