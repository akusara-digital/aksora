import { Suspense } from "react";
import type { Metadata } from "next";
import { ProjectsClient } from "./projects-client";
import { Skeleton } from "@/components/ui/skeleton";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Projects - Aksora",
  description: "Manage projects, test plans, and engineering assets across your workspace.",
};

export default function ProjectsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full" />}>
      <ProjectsClient />
    </Suspense>
  );
}
