import { isPlatformSuperAdmin } from "@/lib/roles";

export const PLATFORM_OWNER_EMAIL = "contact.akusaradigital@gmail.com";

export function isPlatformOwnerEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase() === PLATFORM_OWNER_EMAIL;
}

export function isAuthorizedPlatformAdmin(
  user?: { role?: string | null; company?: string | null; email?: string | null } | null,
): boolean {
  if (!user) return false;
  return isPlatformOwnerEmail(user.email) || isPlatformSuperAdmin(user.role, user.company);
}
