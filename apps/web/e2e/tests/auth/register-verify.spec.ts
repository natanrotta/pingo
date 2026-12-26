import { type Page, type BrowserContext } from "@playwright/test";
import { test, expect } from "../../fixtures/auth.fixture";
import { readLoginCode } from "../../fixtures/api-client";
import { RegisterPage } from "../../pages/auth/RegisterPage.page";
import { VerifyEmailPage } from "../../pages/auth/VerifyEmailPage.page";
import { DevicesListPage } from "../../pages/devices/DevicesList.page";

function uniqueEmail(prefix: string): string {
  return `e2e+${prefix}-${Date.now()}@example.com`;
}

test.describe("Register + Verify Email", () => {
  test.use({ storageState: { cookies: [], origins: [] }, locale: "pt-BR" });

  // Keep the same account and page so both PIN attempts use one delivery.
  test.describe.serial("real account walkthrough", () => {
    let context: BrowserContext;
    let page: Page;
    let verifyEmailPage: VerifyEmailPage;
    let pin: string;
    const email = uniqueEmail("register");

    test.beforeAll(async ({ browser }) => {
      context = await browser.newContext({
        storageState: { cookies: [], origins: [] },
        locale: "pt-BR",
      });
      page = await context.newPage();
      const registerPage = new RegisterPage(page);
      verifyEmailPage = new VerifyEmailPage(page);
      await registerPage.goto();

      // The verification form mounts before the first PIN reaches the mailbox.
      const [sent] = await Promise.all([
        page.waitForResponse("**/api/auth/email-verification/send"),
        registerPage.register({
          name: "E2E Tester",
          email,
          password: "StrongPass123!",
        }),
      ]);
      expect(sent.ok()).toBe(true);
      pin = readLoginCode(email);
    });

    test.afterAll(async () => {
      await context.close();
    });

    test("lands on /verify-email with the address in the subtitle", async () => {
      await expect(page).toHaveURL(/\/verify-email/, { timeout: 15000 });
      await verifyEmailPage.expectSubtitleContains(email);
    });

    // ── Negative path ──────────────────────────────────────────
    test("a wrong PIN shows an error and clears the inputs", async () => {
      await verifyEmailPage.verifyPin(pin === "000000" ? "000001" : "000000");
      await expect(verifyEmailPage.toast).toContainText(
        /código inválido|invalid code/i,
      );
      await verifyEmailPage.expectPinCleared();
    });

    test("the delivered PIN opens the app after a wrong attempt", async () => {
      await verifyEmailPage.verifyPin(pin);
      await expect(page).toHaveURL(/\/devices$/, { timeout: 15000 });
      await expect(new DevicesListPage(page).pageTitle).toBeVisible();
    });
  });

  // ── Negative path ──────────────────────────────────────────
  test("an already-verified answer on auto-send redirects to /sign-in", async ({
    page,
  }) => {
    const verifyEmailPage = new VerifyEmailPage(page);
    // Simulate a second tab confirming the account before this one sends.
    await page.route("**/api/auth/email-verification/send", (route) =>
      route.fulfill({
        status: 400,
        json: {
          ok: false,
          error: {
            message: "Este e-mail já foi confirmado. Entre para continuar.",
            code: "AUTH_EMAIL_ALREADY_VERIFIED",
          },
        },
      }),
    );

    await verifyEmailPage.goto();

    await expect(page).toHaveURL(/\/sign-in/, { timeout: 15000 });
    await expect(verifyEmailPage.toast).toContainText(
      /já foi confirmado|already confirmed/i,
    );
  });

  test("rejects a weak password on registration without any request", async ({
    page,
  }) => {
    const registerPage = new RegisterPage(page);
    await registerPage.goto();

    let requested = false;
    await page.route("**/api/auth/sign-up", async (route) => {
      requested = true;
      await route.continue();
    });

    await registerPage.register({
      name: "E2E Tester",
      email: uniqueEmail("weak"),
      password: "weakpass",
    });

    await expect(
      page.getByText(
        /a senha não atende todos os requisitos|the password doesn't meet all requirements/i,
      ),
    ).toBeVisible();
    expect(requested).toBe(false);
  });
});
