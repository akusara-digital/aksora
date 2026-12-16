import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

let currentPathname = "/test-cases";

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

import { SectionSubNav } from "@/components/layout/section-sub-nav";

describe("SectionSubNav", () => {
  it("renders Cases & Suites + Test Plans tabs when on /test-cases or /test-suites", () => {
    currentPathname = "/test-cases";
    const html = renderToStaticMarkup(<SectionSubNav />);
    expect(html).toContain('href="/test-cases"');
    expect(html).toContain('href="/test-plans"');
    expect(html).not.toContain('href="/exploratory"');
    expect(html).toContain("Cases &amp; Suites");
    expect(html).toContain("Test Plans");
  });

  it("renders Test Runs execution tabs including Exploratory when on /test-execution or /exploratory", () => {
    currentPathname = "/exploratory";
    const html = renderToStaticMarkup(<SectionSubNav />);
    expect(html).toContain('href="/test-execution"');
    expect(html).toContain('href="/exploratory"');
    expect(html).toContain('href="/schedules"');
    expect(html).toContain('href="/recordings"');
    expect(html).toContain("Test Runs");
    expect(html).toContain("Exploratory (SBTM)");
  });

  it("renders Tasks & Flow tabs when on /tasks or /gantt", () => {
    currentPathname = "/tasks";
    let html = renderToStaticMarkup(<SectionSubNav />);
    expect(html).toContain('href="/tasks"');
    expect(html).toContain('href="/gantt"');
    expect(html).toContain("Tasks Board");
    expect(html).toContain("Gantt Timeline");
    expect(html).not.toContain("Daily Standup");
    expect(html).not.toContain("Sprints Backlog");

    currentPathname = "/gantt";
    html = renderToStaticMarkup(<SectionSubNav />);
    expect(html).toContain('href="/tasks"');
    expect(html).toContain('href="/gantt"');
    expect(html).not.toContain("Daily Standup");
    expect(html).not.toContain("Sprints Backlog");
  });

  it("hides extra Daily Work sub-tabs on /work-logs when DAILY_WORK_EXTRA_SUB_TABS is disabled", () => {
    currentPathname = "/meeting-notes";
    let html = renderToStaticMarkup(<SectionSubNav />);
    expect(html).toContain('href="/work-logs"');
    expect(html).toContain("Daily Work");
    expect(html).not.toContain('href="/notes"');
    expect(html).not.toContain('href="/vault"');

    currentPathname = "/work-logs";
    html = renderToStaticMarkup(<SectionSubNav />);
    expect(html).toBe("");
  });

  it("hides Reports sub-tabs when REPORTS_EXTRA_SUB_TABS is disabled (single-page Reports)", () => {
    currentPathname = "/weekly-report";
    expect(renderToStaticMarkup(<SectionSubNav />)).toBe("");

    currentPathname = "/reports/test-coverage";
    expect(renderToStaticMarkup(<SectionSubNav />)).toBe("");
  });

  it("returns null on standalone pages like /dashboard or /projects", () => {
    currentPathname = "/dashboard";
    const html = renderToStaticMarkup(<SectionSubNav />);
    expect(html).toBe("");

    currentPathname = "/projects";
    const htmlProjects = renderToStaticMarkup(<SectionSubNav />);
    expect(htmlProjects).toBe("");
  });
});
