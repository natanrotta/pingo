import { test, expect } from "../../fixtures/auth.fixture";
import { waitForSettledUi } from "../../fixtures/visual";
import { InboxPage } from "../../pages/conversations/InboxPage.page";
import { DeviceDetailPage } from "../../pages/devices/DeviceDetail.page";
import { DevicesListPage } from "../../pages/devices/DevicesList.page";
import { SandboxPage } from "../../pages/messaging/SandboxPage.page";
import { ProfilePage } from "../../pages/settings/ProfilePage.page";
import { AppShellPage } from "../../pages/shell/AppShell.page";
import {
  API_TOKENS,
  DEVICES,
  USER,
  mockApiSettings,
  mockInbox,
  mockVisualData,
} from "./screens-data";

/** Visual regression in both themes, with fixed data and a pinned clock.
 * Review the diff before accepting a layout change with --update-snapshots. */
const SCHEMES = ["light", "dark"] as const;
const DESKTOP = { width: 1280, height: 900 };
const MOBILE = { width: 390, height: 844 };

test.use({
  contextOptions: { reducedMotion: "reduce" },
  timezoneId: "America/Sao_Paulo",
});

for (const scheme of SCHEMES) {
  test.describe(`Auth screen — ${scheme}`, () => {
    // Signed out, and with the locale pinned: the sign-in page is public.
    test.use({
      colorScheme: scheme,
      viewport: DESKTOP,
      storageState: { cookies: [], origins: [] },
      locale: "pt-BR",
    });

    test("the sign-in screen matches its baseline", async ({ page }) => {
      await page.goto("/sign-in");
      await expect(
        page.getByRole("heading", { name: /acesse sua conta/i }),
      ).toBeVisible();
      await waitForSettledUi(page);

      await expect(page).toHaveScreenshot(`sign-in-${scheme}.png`, {
        // Google renders its own button in an iframe — not ours to pin.
        mask: [page.getByTestId("google-signin")],
      });
    });
  });

  test.describe(`App screens — ${scheme}`, () => {
    test.use({ colorScheme: scheme, viewport: DESKTOP });

    test.beforeEach(async ({ page }) => mockVisualData(page));

    test("the device list matches its baseline", async ({ page }) => {
      const list = new DevicesListPage(page);
      await list.goto();
      await expect(list.rowByName(DEVICES[0].name)).toBeVisible();
      await waitForSettledUi(page);
      await expect(page).toHaveScreenshot(`devices-${scheme}.png`);
    });

    test("all webhook events and Save fit on screen", async ({ page }) => {
      const detail = new DeviceDetailPage(page);
      await page.goto(`/devices/${DEVICES[1].id}?tab=webhooks`);
      await expect(detail.webhooksTab).toHaveAttribute("aria-selected", "true");
      await waitForSettledUi(page);
      // The five events now have individual editors. Check the entire list
      // before opening one so a click cannot scroll a clipped row into view.
      const events = page.getByTestId("device-webhooks").getByRole("list");
      await expect(events.getByRole("listitem")).toHaveCount(5);
      await expect(events).toBeInViewport({ ratio: 1 });
      const row = detail.webhookRow("onReceive");
      await row.getByRole("button", { name: /adicionar URL|add URL/i }).click();
      await expect(row.getByRole("textbox")).toBeVisible();
      await expect(
        row.getByRole("button", { name: /^salvar$|^save$/i }),
      ).toBeInViewport({ ratio: 1 });
      await expect(events).toBeInViewport({ ratio: 1 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await expect(page).toHaveScreenshot(`device-detail-${scheme}.png`);
    });

    test("the sandbox matches its baseline", async ({ page }) => {
      const sandbox = new SandboxPage(page);
      await sandbox.goto(DEVICES[0].id);
      await expect(sandbox.previewEmpty).toBeVisible();
      await expect(sandbox.sendButton).toBeEnabled();
      await waitForSettledUi(page);
      await expect(page).toHaveScreenshot(`sandbox-${scheme}.png`);
    });

    test("the api screen matches its baseline", async ({ page }) => {
      await mockApiSettings(page);
      await page.goto("/api");
      await expect(page).toHaveURL(/settings\?tab=api$/);
      await expect(page.getByText(API_TOKENS[0].name)).toBeVisible();
      await expect(
        page.getByText(/nenhum aplicativo conectado|no connected application/i),
      ).toBeVisible();
      await expect(page.getByText(/operacional|operational/i)).toBeVisible();
      await waitForSettledUi(page);
      await expect(page).toHaveScreenshot(`api-${scheme}.png`, {
        // The health check reports this browser's actual round trip.
        mask: [page.getByText(/^(latência|latency) \d+ ms$/i)],
      });
    });

    test("the inbox matches its baseline", async ({ page }) => {
      await mockInbox(page);
      const inbox = new InboxPage(page);
      await inbox.goto();
      await inbox.openChat("Beatriz Lima");
      await expect(
        inbox.thread.getByText("Abrimos sim, das 9h às 13h."),
      ).toBeVisible();
      await waitForSettledUi(page);
      await expect(page).toHaveScreenshot(`inbox-${scheme}.png`);
    });

    test("the profile page matches its baseline", async ({ page }) => {
      const profile = new ProfilePage(page);
      await profile.goto();
      await expect(profile.fullNameInput).toHaveValue(USER.name);
      await waitForSettledUi(page);
      await expect(page).toHaveScreenshot(`profile-${scheme}.png`);
    });

    test.describe("mobile", () => {
      test.use({ viewport: MOBILE });

      test("the bottom-nav shell matches its baseline", async ({ page }) => {
        const list = new DevicesListPage(page);
        await list.goto();
        await expect(new AppShellPage(page).mainNav).toBeVisible();
        await expect(list.rowByName(DEVICES[0].name)).toBeVisible();
        await waitForSettledUi(page);
        await expect(page).toHaveScreenshot(`devices-mobile-${scheme}.png`);
      });
    });
  });
}
