// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockRefresh = vi.fn();
const mockSetLocale = vi.fn();
const mockToast = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

vi.mock("@/hooks/use-translation", () => ({
  useTranslation: () => ({ locale: "en", setLocale: mockSetLocale }),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: (...args: unknown[]) => mockToast(...args),
}));

vi.mock("@/components/settings/profile-two-factor", () => ({
  ProfileTwoFactor: () => <div data-testid="profile-2fa" />,
}));

vi.mock("@/components/shared/theme-switcher", () => ({
  ThemeSwitcher: () => <div data-testid="theme-switcher" />,
}));

import { ProfileForm } from "@/app/settings/profile/profile-form";

describe("ProfileForm", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders without password fields and includes ThemeSwitcher", () => {
    render(
      <ProfileForm
        user={{ id: 1, name: "Wahyu", email: "wahyu@gmail.com", role: "admin", locale: "en" }}
      />,
    );
    expect(screen.queryByText(/New Password/i)).toBeNull();
    expect(screen.queryByText(/Confirm New Password/i)).toBeNull();
    expect(screen.getByTestId("theme-switcher")).toBeDefined();
    expect(screen.getByTestId("profile-2fa")).toBeDefined();
  });

  it("submits profile updates via PATCH /api/auth/profile", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <ProfileForm
        user={{ id: 1, name: "Wahyu", email: "wahyu@gmail.com", role: "admin", locale: "en" }}
      />,
    );

    const nameInput = screen.getByPlaceholderText("Your Name");
    fireEvent.change(nameInput, { target: { value: "Wahyu Priyono" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/auth/profile",
        expect.objectContaining({
          method: "PATCH",
        }),
      );
    });
    expect(mockToast).toHaveBeenCalledWith("Profile updated successfully!", "success");
    fetchSpy.mockRestore();
  });
});
