import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

let currentPathname = "/work-logs";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    prefetch: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { TopBreadcrumbs, getDefaultCrumbsForPath } from "@/components/layout/breadcrumb";
import { BreadcrumbProvider } from "@/components/layout/breadcrumb-context";
import { getDetailViewCrumbs } from "@/components/module/module-workspace-utils";

describe("TopBreadcrumbs", () => {
  it("derives default breadcrumbs for /work-logs at the top", () => {
    currentPathname = "/work-logs";
    const html = renderToStaticMarkup(
      <BreadcrumbProvider>
        <TopBreadcrumbs />
      </BreadcrumbProvider>
    );
    expect(html).toContain("Daily Work");
    expect(html).toContain("Work Logs");
  });

  it("derives default breadcrumbs for /reports/test-coverage at the top", () => {
    currentPathname = "/reports/test-coverage";
    const html = renderToStaticMarkup(
      <BreadcrumbProvider>
        <TopBreadcrumbs />
      </BreadcrumbProvider>
    );
    expect(html).toContain("Reports");
    expect(html).toContain("Quality &amp; Coverage");
  });

  it("derives default breadcrumbs for /tasks and /bugs", () => {
    expect(getDefaultCrumbsForPath("/tasks")).toEqual([
      { label: "Tasks", href: "/tasks" },
      { label: "Tasks Board" },
    ]);
    expect(getDefaultCrumbsForPath("/bugs")).toEqual([
      { label: "Bugs", href: "/bugs" },
      { label: "Bug Tracker" },
    ]);
  });

  it("derives hierarchical breadcrumbs for detail sub-pages", () => {
    expect(getDefaultCrumbsForPath("/projects/12")).toEqual([
      { label: "My Space", href: "/projects" },
      { label: "Projects", href: "/projects" },
      { label: "Project Hub" },
    ]);
    expect(getDefaultCrumbsForPath("/test-plans/tp-token")).toEqual([
      { label: "Test Management", href: "/test-cases" },
      { label: "Test Plans", href: "/test-plans" },
      { label: "Plan Detail" },
    ]);
    expect(getDefaultCrumbsForPath("/test-cases/detail/tc-token")).toEqual([
      { label: "Test Management", href: "/test-cases" },
      { label: "Cases & Suites", href: "/test-cases" },
      { label: "Case Detail" },
    ]);
    expect(getDefaultCrumbsForPath("/test-execution/run-1")).toEqual([
      { label: "Test Management", href: "/test-cases" },
      { label: "Test Runs", href: "/test-execution" },
      { label: "Execution Run" },
    ]);
    expect(getDefaultCrumbsForPath("/work-logs")).toEqual([
      { label: "Daily Work", href: "/work-logs" },
      { label: "Work Logs" },
    ]);
    expect(getDefaultCrumbsForPath("/notes")).toEqual([
      { label: "Daily Work", href: "/work-logs" },
      { label: "Personal Notes" },
    ]);
    expect(getDefaultCrumbsForPath("/meeting-notes")).toEqual([
      { label: "Daily Work", href: "/work-logs" },
      { label: "Meeting Notes" },
    ]);
    expect(getDefaultCrumbsForPath("/vault")).toEqual([
      { label: "Daily Work", href: "/work-logs" },
      { label: "Password Vault" },
    ]);
    expect(getDefaultCrumbsForPath("/test-plans/projects/VanApp")).toEqual([
      { label: "Test Management", href: "/test-cases" },
      { label: "Test Plans", href: "/test-plans" },
      { label: "Project Plans" },
    ]);
    expect(getDefaultCrumbsForPath("/test-suites/st-1")).toEqual([
      { label: "Test Management", href: "/test-cases" },
      { label: "Test Suites", href: "/test-suites" },
      { label: "Suite Detail" },
    ]);
    expect(getDefaultCrumbsForPath("/sprints")).toEqual([
      { label: "Tasks", href: "/tasks" },
      { label: "Sprints" },
    ]);
  });

  it("derives Section > Module > Item flow in getDetailViewCrumbs", () => {
    expect(
      getDetailViewCrumbs("bugs", "Bugs", {
        project: "VanApp",
        title: "[Notifications] - Pengguna belum dapat menghapus notifikasi",
      })
    ).toEqual([
      { label: "Bugs", href: "/bugs" },
      { label: "Bug Tracker", href: "/bugs" },
      { label: "[Notifications] - Pengguna belum dapat men…" },
    ]);

    expect(
      getDetailViewCrumbs("bugs", "Bugs", {
        project: "VanApp",
        code: "BUG-172",
        title: "Some title",
      })
    ).toEqual([
      { label: "Bugs", href: "/bugs" },
      { label: "Bug Tracker", href: "/bugs" },
      { label: "BUG-172" },
    ]);

    expect(
      getDetailViewCrumbs("tasks", "Tasks", {
        title: "Implement auth",
      })
    ).toEqual([
      { label: "Tasks", href: "/tasks" },
      { label: "Tasks Board", href: "/tasks" },
      { label: "Implement auth" },
    ]);
  });
});
