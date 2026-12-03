import { redirect } from "next/navigation";
import { ShieldCheck } from "@phosphor-icons/react/dist/ssr";
import { PageShell } from "@/components/layout/page-shell";
import { AdminDashboardClient, AdminExportButton } from "@/components/admin/admin-dashboard-client";
import { getCurrentUser } from "@/lib/auth";
import { isPlatformOwnerEmail } from "@/lib/platform-owner";

export const dynamic = "force-dynamic";

export default async function AdminDashboardSettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!isPlatformOwnerEmail(user.email)) redirect("/settings");

  return (
    <PageShell
      icon={<ShieldCheck size={22} weight="bold" />}
      title="Admin Dashboard"
      description="Manage platform workspaces, revenue, support tickets, audit logs, and abuse signals."
      crumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Settings", href: "/settings" },
        { label: "Admin Dashboard" },
      ]}
      actions={<AdminExportButton />}
    >
      <AdminDashboardClient />
    </PageShell>
  );
}
