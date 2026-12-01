import { db } from "@/lib/db";
import { isManagementAdmin } from "@/lib/roles";
import { getProjectMemberRole } from "@/lib/project-members";

export type ProjectAccessMode = "workspace" | "members_only";
type AccessUser = { id: number; role: string; company: string };

export async function canAccessProject(
  user: AccessUser,
  projectId: number,
  accessMode?: string | null,
): Promise<boolean> {
  if (accessMode !== "members_only") return true;
  if (isManagementAdmin(user.role, user.company)) return true;
  const memberRole = await getProjectMemberRole(projectId, user.id);
  return Boolean(memberRole);
}

export async function filterAccessibleProjects<
  T extends { id: number; accessMode?: string | null },
>(
  user: AccessUser | null,
  projects: T[],
): Promise<T[]> {
  if (!user || projects.length === 0) return projects;
  if (isManagementAdmin(user.role, user.company)) return projects;

  const hasRestricted = projects.some((p) => p.accessMode === "members_only");
  if (!hasRestricted) return projects;

  const rows = await db.query<{ projectId: number }>(
    `SELECT "projectId" FROM "ProjectMember" WHERE "userId" = CAST(? AS INTEGER)`,
    [user.id],
  );
  const memberProjectIds = new Set(rows.map((r) => Number(r.projectId)));
  return projects.filter(
    (p) => p.accessMode !== "members_only" || memberProjectIds.has(Number(p.id)),
  );
}
