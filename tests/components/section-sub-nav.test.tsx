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

  it("hides sub-nav on simplified single-page sections (Test Runs, Tasks, Daily Work, Reports)", () => {
    for (const path of ["/test-execution", "/exploratory", "/tasks", "/gantt", "/work-logs", "/meeting-notes", "/weekly-report", "/reports/test-coverage"]) {
      currentPathname = path;
      expect(renderToStaticMarkup(<SectionSubNav />)).toBe("");
    }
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
