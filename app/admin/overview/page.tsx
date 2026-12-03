import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isPlatformOwnerEmail } from "@/lib/platform-owner";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!isPlatformOwnerEmail(user.email)) redirect("/settings");
  redirect("/settings/admin-dashboard");
}
