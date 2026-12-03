import { redirect } from "next/navigation";
import { Database } from "@phosphor-icons/react/dist/ssr";
import { PageShell } from "@/components/layout/page-shell";
import { GlobalInfraMonitor } from "@/components/settings/global-infra-monitor";
import { getCurrentUser } from "@/lib/auth";
import { isPlatformOwnerEmail } from "@/lib/platform-owner";

export const dynamic = "force-dynamic";

export default async function GlobalAdminSettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!isPlatformOwnerEmail(user.email)) redirect("/settings");

  return (
    <PageShell
      icon={<Database size={22} weight="bold" />}
      title="Global Infra & Storage"
      description="Platform-owner diagnostics for PostgreSQL capacity, Vercel Blob storage, and runtime health."
      crumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Settings", href: "/settings" },
        { label: "Global Infra & Storage" },
      ]}
    >
      <GlobalInfraMonitor />
    </PageShell>
  );
}
