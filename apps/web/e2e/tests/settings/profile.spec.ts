import { test, expect } from "../../fixtures/auth.fixture";
import { apiClient } from "../../fixtures/api-client";
import { uniqueName } from "../../fixtures/test-data";
import { ProfilePage } from "../../pages/settings/ProfilePage.page";

test.describe("Profile", () => {
  let profilePage: ProfilePage;
  let originalProfile: { name: string; email: string };

  test.beforeAll(async () => {
    originalProfile = await apiClient.getMe();
  });

  test.afterAll(async () => {
    try {
      await apiClient.put("/auth/profile", { name: originalProfile.name });
    } catch {
      // Best-effort restoration of the seed user shared by the suite.
    }
  });

  test.beforeEach(async ({ page }) => {
    profilePage = new ProfilePage(page);
    await profilePage.goto();
  });

  test("saves a changed name and persists it after reload", async ({
    page,
  }) => {
    const newName = uniqueName("E2E Profile");
    await expect(profilePage.saveButton).toBeDisabled();
    await profilePage.fillFullName(newName);
    await expect(profilePage.saveButton).toBeEnabled();
    await profilePage.save();
    await expect(profilePage.toast(/nome salvo|name saved/i)).toBeVisible();
    await expect(profilePage.saveButton).toBeDisabled();

    await page.reload();
    await expect(profilePage.fullNameInput).toHaveValue(newName);
  });

  test("requests a password reset for the signed-in e-mail", async () => {
    await profilePage.requestPasswordReset();
    await expect(
      profilePage.toast(/link enviado para|link sent to/i),
    ).toContainText(originalProfile.email);
  });

  // ── Negative path ──────────────────────────────────────────────────────

  test("does not save an empty or whitespace-only name", async ({ page }) => {
    const savedName = await profilePage.fullNameInput.inputValue();
    for (const emptyName of ["", "   "]) {
      await profilePage.fillFullName(emptyName);
      await expect(
        page.getByText(/informe seu nome|enter your name/i),
      ).toBeVisible();
      await expect(profilePage.saveButton).toBeDisabled();
    }

    await page.reload();
    await expect(profilePage.fullNameInput).toHaveValue(savedName);
  });
});
