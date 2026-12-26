import { test, expect } from "../fixtures/auth.fixture";
import { createLoginUser, readLoginCode } from "../fixtures/api-client";
import { SignInPage } from "../pages/auth/SignInPage.page";
import { DevicesListPage } from "../pages/devices/DevicesList.page";
import { ProfilePage } from "../pages/settings/ProfilePage.page";

test.describe("auth", () => {
  test("logs in through the UI with the e-mail code and opens the app", async ({
    page,
    context,
  }) => {
    // The setup user's login code may still be within its resend cooldown.
    const user = await createLoginUser();
    await context.clearCookies();
    const signIn = new SignInPage(page);
    await signIn.goto();
    await signIn.signIn(user.email, user.password);

    // The local mail provider writes the code before the challenge appears.
    await expect(signIn.codeInput).toBeVisible();
    await expect(signIn.submitButton).toBeDisabled();
    await signIn.codeInput.fill(readLoginCode(user.email));
    await signIn.submit();

    await expect(page).toHaveURL(/\/devices$/, { timeout: 15000 });
    await expect(new DevicesListPage(page).pageTitle).toBeVisible();
  });

  test("an authenticated session can open settings", async ({ page }) => {
    const profile = new ProfilePage(page);
    await profile.goto();
    await expect(profile.pageTitle).toBeVisible();
    await expect(profile.fullNameInput).toBeVisible();
  });
});
