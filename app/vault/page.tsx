import { Suspense } from "react";
import type { Metadata } from "next";
import { VaultClient } from "./vault-client";
import { Skeleton } from "@/components/ui/skeleton";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Password Vault",
};

export default function VaultPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full" />}>
      <VaultClient />
    </Suspense>
  );
}
