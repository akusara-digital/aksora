/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { StreamlinedBugForm } from "@/components/bugs/streamlined-bug-form";

describe("StreamlinedBugForm", () => {
  afterEach(() => {
    cleanup();
  });

  const defaultProps = {
    projectOptions: [{ label: "Project Alpha", value: "Project Alpha" }],
    defaultProject: "Project Alpha",
    onCancel: vi.fn(),
    onSubmit: vi.fn(),
  };

  it("renders essential fields and handles submission", () => {
    const handleSubmit = vi.fn();
    render(<StreamlinedBugForm {...defaultProps} onSubmit={handleSubmit} />);

    // Check essential fields
    const titleInput = screen.getByPlaceholderText(/e\.g\. checkout button unresponsive/i);
    expect(titleInput).toBeDefined();

    fireEvent.change(titleInput, { target: { value: "Cart total calculation bug" } });

    // Submit form
    const submitBtn = screen.getByRole("button", { name: /create bug/i });
    fireEvent.click(submitBtn);

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    const submittedPayload = handleSubmit.mock.calls[0][0];
    expect(submittedPayload.title).toBe("Cart total calculation bug");
    expect(submittedPayload.project).toBe("Project Alpha");
    expect(submittedPayload.severity).toBe("medium");
  });

  it("renders Push to Jira button when a Jira tracker is enabled and submits with pushToJira config", async () => {
    const handleSubmit = vi.fn();
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (String(url) === "/api/issue-trackers") {
        return {
          ok: true,
          json: async () => ({
            data: [{ id: 1, name: "Jira", kind: "jira", enabled: true, defaultProject: "VANA" }],
          }),
        };
      }
      return { ok: true, json: async () => ({ data: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      render(<StreamlinedBugForm {...defaultProps} onSubmit={handleSubmit} />);

      const pushJiraBtn = await screen.findByRole("button", { name: /push to jira/i });
      expect(pushJiraBtn).toBeDefined();

      // Enter title so validation passes
      const titleInput = screen.getByPlaceholderText(/e\.g\. checkout button unresponsive/i);
      fireEvent.change(titleInput, { target: { value: "Jira upload bug" } });

      fireEvent.click(pushJiraBtn);

      expect(handleSubmit).toHaveBeenCalledTimes(1);
      expect(handleSubmit.mock.calls[0][0].title).toBe("Jira upload bug");
      expect(handleSubmit.mock.calls[0][1]).toEqual(
        expect.objectContaining({
          pushToJira: true,
          jiraConfig: expect.objectContaining({ trackerId: 1 }),
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("allows toggling optional details accordion", () => {
    render(<StreamlinedBugForm {...defaultProps} />);

    const optionalTrigger = screen.getByRole("button", { name: /additional details/i });
    expect(optionalTrigger).toBeDefined();

    // Initially optional inputs like Suggested Dev should not be visible or expanded
    fireEvent.click(optionalTrigger);

    // After clicking, the field should be present
    const devInput = screen.getByPlaceholderText(/type name or email/i);
    expect(devInput).toBeDefined();
  });

  it("does not render create another checkbox in footer", () => {
    render(<StreamlinedBugForm {...defaultProps} />);
    expect(screen.queryByRole("checkbox", { name: /create another/i })).toBeNull();
  });

  it("submits form on Ctrl+Enter keyboard shortcut", () => {
    const handleSubmit = vi.fn();
    render(<StreamlinedBugForm {...defaultProps} onSubmit={handleSubmit} />);

    const titleInput = screen.getByPlaceholderText(/e\.g\. checkout button unresponsive/i);
    fireEvent.change(titleInput, { target: { value: "Keyboard shortcut test bug" } });

    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true });

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    expect(handleSubmit.mock.calls[0][0].title).toBe("Keyboard shortcut test bug");
  });
});
