import { describe, expect, it } from "vitest";
import { resolveFormSelectOption } from "@/components/module/module-workspace-form-select";

describe("resolveFormSelectOption", () => {
  const priorityOpts = [
    { label: "P0", value: "P0" },
    { label: "P1", value: "P1" },
    { label: "P2", value: "P2" },
    { label: "P3", value: "P3" },
  ];

  const statusOpts = [
    { label: "Backlog", value: "backlog" },
    { label: "To Do", value: "todo" },
    { label: "In Progress", value: "in_progress" },
    { label: "Completed", value: "completed" },
  ];

  it("maps legacy priority labels like Medium to P2", () => {
    expect(resolveFormSelectOption(priorityOpts, "Medium", "priority")).toEqual({
      label: "P2",
      value: "P2",
    });
    expect(resolveFormSelectOption(priorityOpts, "Critical", "priority")).toEqual({
      label: "P0",
      value: "P0",
    });
  });

  it("matches status by label or value case-insensitively", () => {
    expect(resolveFormSelectOption(statusOpts, "To Do", "status")).toEqual({
      label: "To Do",
      value: "todo",
    });
    expect(resolveFormSelectOption(statusOpts, "TODO", "status")).toEqual({
      label: "To Do",
      value: "todo",
    });
  });

  it("returns null for unknown values", () => {
    expect(resolveFormSelectOption(priorityOpts, "Unknown", "priority")).toBeNull();
    expect(resolveFormSelectOption(statusOpts, "", "status")).toBeNull();
  });
});
