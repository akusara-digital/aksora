export const PLATFORM_OWNER_EMAIL = "contact.akusaradigital@gmail.com";

export function isPlatformOwnerEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase() === PLATFORM_OWNER_EMAIL;
}
