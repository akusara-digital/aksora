/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { AiBugActions } from "@/components/bugs/ai-bug-actions";

vi.mock("@/lib/ai-keys", () => ({
  isAiConfigured: () => true,
  getActiveAiCredentials: () => ({}),
}));

describe("AiBugActions", () => {
  afterEach(() => {
    cleanup();
  });

  const base = { id: 1, title: "Checkout 500" };

  it("always shows the root cause action", () => {
    render(<AiBugActions bug={{ ...base, status: "open" }} />);
    expect(screen.getByRole("button", { name: /analyze root cause/i })).toBeTruthy();
  });

  it("shows regression case action only for closed bugs", () => {
    const { unmount } = render(<AiBugActions bug={{ ...base, status: "open" }} />);
    expect(screen.queryByRole("button", { name: /create regression case/i })).toBeNull();
    unmount();

    render(<AiBugActions bug={{ ...base, status: "closed" }} />);
    expect(screen.getByRole("button", { name: /create regression case/i })).toBeTruthy();
  });
});
