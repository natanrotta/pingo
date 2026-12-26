import { type Page } from "@playwright/test";
import { test, expect } from "../../fixtures/auth.fixture";
import {
  createMockDevice,
  createMockOfficialDevice,
  createMockTemplate,
} from "../../fixtures/test-data";
import { TemplatesPage } from "../../pages/templates/TemplatesPage.page";

/**
 * The templates of an official device.
 *
 * They come from Meta, and the e2e backend has no Meta app. So the device, its
 * templates and the import are answered here: no real-backend path can create
 * them.
 */
const DEVICE = createMockOfficialDevice({
  id: "0e2e0000-0000-4000-8000-000000000005",
  name: "Loja",
});
const accountTemplate = (id: string, name: string) =>
  createMockTemplate({
    id,
    name,
    metaTemplateId: `meta-${id}`,
    wabaId: DEVICE.wabaId,
    deviceIds: [DEVICE.id],
    recentSends: 0,
  });
const TEMPLATES = [
  accountTemplate("t1", "pedido_enviado"),
  {
    ...accountTemplate("t2", "summer_sale"),
    language: "en_US",
    category: "MARKETING",
    status: "PAUSED",
    canSend: false,
    body: "Our summer sale started.",
    variables: [],
  },
];
const createSync = (overrides: Record<string, unknown> = {}) => ({
  status: "DONE",
  savedTemplates: TEMPLATES.length,
  errorReason: null,
  startedAt: "2026-03-10T12:00:00.000Z",
  finishedAt: "2026-03-10T12:01:00.000Z",
  ...overrides,
});

const catalogPath = "**/api/official/templates";

async function mockTemplates(
  page: Page,
  sync: ReturnType<typeof createSync> | null,
  deviceId?: string,
) {
  await page.route("**/api/devices", (route) =>
    route.fulfill({
      json: {
        ok: true,
        data: [createMockDevice({ id: "other", name: "Vendas" }), DEVICE],
      },
    }),
  );
  const catalog = { templates: TEMPLATES, sync, truncated: false };
  const path = deviceId ? `${catalogPath}\\?deviceId=${deviceId}` : catalogPath;
  await page.route(path, (route) =>
    route.fulfill({ json: { ok: true, data: catalog } }),
  );
  return catalog;
}

test.describe("Template Sync", () => {
  let templatesPage: TemplatesPage;

  test.beforeEach(({ page }) => {
    templatesPage = new TemplatesPage(page);
  });

  test("searches and filters the templates of the official device", async ({
    page,
  }) => {
    await mockTemplates(page, createSync(), DEVICE.id);
    await templatesPage.goto(DEVICE.id);

    await expect(templatesPage.pageTitle).toBeVisible();
    await expect(templatesPage.deviceFilter).toHaveText(DEVICE.name);
    await expect(templatesPage.template("summer_sale")).toBeVisible();

    await templatesPage.filterBy("status", /^aprovados$|^approved$/i);
    await expect(templatesPage.template("summer_sale")).toBeHidden();
    await expect(templatesPage.template("pedido_enviado")).toBeVisible();

    await templatesPage.filterBy("language", /\(en_US\)/i);
    await expect(templatesPage.noResultsState).toBeVisible();

    await templatesPage.filterBy("status", /^todos$|^all$/i);
    await expect(templatesPage.template("summer_sale")).toBeVisible();
    await templatesPage.search("pedido");
    await expect(templatesPage.noResultsState).toBeVisible();
  });

  test("imports from Meta, and follows it until the end", async ({ page }) => {
    const catalog = await mockTemplates(page, null);
    // The sync now returns the finished import. Keep it pending until the
    // progress indicator and disabled button have both been observed.
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    await page.route(`${catalogPath}/sync`, async (route) => {
      await pending;
      catalog.templates = [accountTemplate("t3", "novo_modelo")];
      catalog.sync = createSync({ savedTemplates: 1 });
      await route.fulfill({ json: { ok: true, data: catalog.sync } });
    });
    await templatesPage.goto();
    await expect(templatesPage.template("pedido_enviado")).toBeVisible();
    await templatesPage.syncButton.click();
    try {
      await expect(templatesPage.syncing).toBeVisible();
      await expect(templatesPage.syncButton).toBeDisabled();
    } finally {
      finish();
    }

    await expect(templatesPage.template("novo_modelo")).toBeVisible();
    await expect(templatesPage.synced).toBeVisible();
    await expect(templatesPage.syncing).toBeHidden();
    await expect(templatesPage.syncButton).toBeEnabled();
  });

  // ── Negative path ──────────────────────────────────────────────────────
  test("a failed import says why and keeps the templates", async ({ page }) => {
    await mockTemplates(
      page,
      createSync({ status: "FAILED", errorReason: "auth_invalid" }),
    );
    await templatesPage.goto();

    await expect(templatesPage.syncFailedTitle).toBeVisible();
    await expect(
      page.getByText(/o acesso à meta expirou|the access to meta expired/i),
    ).toBeVisible();
    await expect(templatesPage.template("pedido_enviado")).toBeVisible();
  });

  test("with no official device, it says so and leads to the devices", async ({
    page,
  }) => {
    await page.route("**/api/devices", (route) =>
      route.fulfill({
        json: {
          ok: true,
          data: [createMockDevice({ id: "other", name: "Vendas" })],
        },
      }),
    );
    await templatesPage.goto();

    await expect(templatesPage.noDeviceState).toBeVisible();
    await templatesPage.goToDevicesButton.click();
    await expect(page).toHaveURL(/\/devices$/);
  });
});
