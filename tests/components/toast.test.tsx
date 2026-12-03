/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, act, fireEvent } from "@testing-library/react";

import { Toaster, toast } from "@/components/ui/toast";

describe("toast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("deduplicates identical toasts while the first one is still visible", async () => {
    render(<Toaster />);

    await act(async () => {
      toast("Draft restored", "info");
      toast("Draft restored", "info");
    });

    expect(screen.getAllByText("Draft restored")).toHaveLength(1);
  });

  it("allows the same toast again after the first one disappears", async () => {
    render(<Toaster />);

    await act(async () => {
      toast("Draft restored later", "info", { duration: 1000 });
    });

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    await act(async () => {
      toast("Draft restored later", "info");
    });

    expect(screen.getAllByText("Draft restored later")).toHaveLength(1);
  });

  it("replaces previous toast so only one notification is visible at a time", async () => {
    render(<Toaster />);

    await act(async () => {
      toast("First notification", "info");
      toast("Second notification", "success");
    });

    expect(screen.queryByText("First notification")).toBeNull();
    expect(screen.getAllByText("Second notification")).toHaveLength(1);
  });

  it("stays visible for 5 seconds by default and closes on X button click", async () => {
    render(<Toaster />);

    await act(async () => {
      toast("Possible duplicate (40%): Sample bug", "warning");
    });

    act(() => {
      vi.advanceTimersByTime(4900);
    });
    expect(screen.getByText("Possible duplicate (40%): Sample bug")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /close notification/i }));
    expect(screen.queryByText("Possible duplicate (40%): Sample bug")).toBeNull();
  });
});
