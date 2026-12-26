import { type Page } from "@playwright/test";
import { test, expect } from "../../fixtures/auth.fixture";
import { deviceApi } from "../../fixtures/api-client";
import { createMockDevice, createUniqueDevice } from "../../fixtures/test-data";
import { DeviceDetailPage } from "../../pages/devices/DeviceDetail.page";
import { DevicesListPage } from "../../pages/devices/DevicesList.page";
import { SandboxPage } from "../../pages/messaging/SandboxPage.page";

// WHATSAPP_ENABLED=false: only the offline case can use a real device.
// The other cases simulate the connected number, its sends and their receipts.
const CONNECTED_DEVICE = createMockDevice({
  id: "e2e-sandbox-device",
  name: "Sandbox E2E Device",
  identifier: "5511999998888",
  status: "CONNECTED",
});
const DEVICE_ROUTE = `**/api/devices/${CONNECTED_DEVICE.id}`;
const PHONE = "11988887777";
const RECIPIENT = { phone: "5511988887777" };

async function mockConnectedDevice(page: Page) {
  await page.route(DEVICE_ROUTE, (route) =>
    route.fulfill({ json: { ok: true, data: CONNECTED_DEVICE } }),
  );
  await page.route(`${DEVICE_ROUTE}/webhook-deliveries`, (route) =>
    route.fulfill({ json: { ok: true, data: [] } }),
  );
}

async function mockSends(page: Page) {
  const sends: { body: unknown; idempotencyKey: string | undefined }[] = [];
  await page.route(`${DEVICE_ROUTE}/messages`, (route) => {
    const request = route.request();
    sends.push({
      body: request.postDataJSON(),
      idempotencyKey: request.headers()["idempotency-key"],
    });
    return route.fulfill({
      json: {
        ok: true,
        data: {
          messageId: `message-${sends.length}`,
          status: "PENDING",
          chatId: null,
          recipient: null,
        },
      },
    });
  });
  await page.route(`${DEVICE_ROUTE}/messages/*`, (route) => {
    const messageId = route.request().url().split("/").pop();
    return route.fulfill({
      json: {
        ok: true,
        data: {
          messageId,
          storedMessageId: messageId,
          chatId: "chat-1",
          status: "READ",
          failureReason: null,
          error: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    });
  });
  return sends;
}

let sandbox: SandboxPage;

test.beforeEach(({ page }) => {
  sandbox = new SandboxPage(page);
});

test.describe("Sandbox Send — offline device", () => {
  let deviceId: string;

  test.beforeEach(async () => {
    deviceId = (await deviceApi.create(createUniqueDevice().name)).id;
  });

  test.afterEach(async () => {
    try {
      await deviceApi.delete(deviceId);
    } catch {
      // Best-effort cleanup of the device created for this test.
    }
  });

  test("blocks sending, shows the empty preview and links back to devices", async ({
    page,
  }) => {
    await sandbox.goto(deviceId);
    await expect(sandbox.pageTitle).toBeVisible();
    await expect(sandbox.offlineNotice).toBeVisible();
    await expect(sandbox.sendButton).toBeDisabled();
    await expect(sandbox.previewEmpty).toBeVisible();
    await new DeviceDetailPage(page).devicesBreadcrumb.click();
    await expect(page).toHaveURL(/\/devices$/);
    await expect(new DevicesListPage(page).pageTitle).toBeVisible();
  });
});

test.describe("Sandbox Send — connected device", () => {
  test.beforeEach(async ({ page }) => {
    await mockConnectedDevice(page);
    await sandbox.goto(CONNECTED_DEVICE.id);
  });

  test("sends text with a fresh Idempotency-Key and the preview reaches READ", async ({
    page,
  }) => {
    const sends = await mockSends(page);
    await sandbox.fillPhone(PHONE);
    await sandbox.fillText("Hello from the sandbox");
    await sandbox.send();

    await expect(sandbox.readReceipts).toBeVisible();
    await expect(sandbox.preview).toContainText("Hello from the sandbox");
    expect(sends).toHaveLength(1);
    expect(sends[0].body).toEqual({
      to: RECIPIENT,
      message: { type: "text", text: "Hello from the sandbox" },
    });
    expect(sends[0].idempotencyKey).toBeTruthy();
  });

  test("sends a burst with distinct Idempotency-Keys and (i/3) suffixes", async ({
    page,
  }) => {
    const sends = await mockSends(page);
    await sandbox.fillPhone(PHONE);
    await sandbox.fillText("Burst message");
    await sandbox.setCount(3);
    await sandbox.send();

    await expect(sandbox.readReceipts).toHaveCount(3);
    expect(sends.map(({ body }) => body)).toEqual(
      [1, 2, 3].map((index) => ({
        to: RECIPIENT,
        message: { type: "text", text: `Burst message (${index}/3)` },
      })),
    );
    expect(
      new Set(sends.map(({ idempotencyKey }) => idempotencyKey).filter(Boolean))
        .size,
    ).toBe(3);
  });

  test("uploads an image and sends its media ID with the phone and caption", async ({
    page,
  }) => {
    const sends = await mockSends(page);
    const image = {
      name: "sample.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      ),
    };
    // The synthetic device sends by media ID, without writing to object storage.
    let upload: Buffer | null = null;
    await page.route("**/api/media", (route) => {
      upload = route.request().postDataBuffer();
      return route.fulfill({
        status: 201,
        json: {
          ok: true,
          data: {
            id: "image-1",
            kind: "image",
            mimeType: image.mimeType,
            fileName: image.name,
            sizeBytes: image.buffer.length,
            usableUntil: new Date(Date.now() + 3600000).toISOString(),
          },
        },
      });
    });
    await sandbox.typeSelect.selectOption("image");
    await sandbox.fillPhone(PHONE);
    await sandbox.chooseImage(image);
    await sandbox.captionInput.fill("A test caption");
    await sandbox.send();

    await expect(sandbox.readReceipts).toBeVisible();
    expect(upload).toEqual(image.buffer);
    expect(sends[0].body).toEqual({
      to: RECIPIENT,
      message: {
        type: "image",
        media: { id: "image-1" },
        caption: "A test caption",
      },
    });
  });

  test("lists groups and addresses the message to the selected group's JID", async ({
    page,
  }) => {
    const sends = await mockSends(page);
    const groupJid = "120363000000000000@g.us";
    await page.route(`${DEVICE_ROUTE}/groups`, (route) =>
      route.fulfill({
        json: { ok: true, data: [{ jid: groupJid, name: "QA Group" }] },
      }),
    );
    await sandbox.groupMode.click();
    await sandbox.selectGroup(groupJid);
    await sandbox.fillText("Hello group");
    await sandbox.send();

    await expect(sandbox.readReceipts).toBeVisible();
    expect(sends[0].body).toEqual({
      to: { chatJid: groupJid },
      message: { type: "text", text: "Hello group" },
    });
  });

  // ── Negative path ──────────────────────────────────────────────────────────
  test("marks the phone field when the API reports the number is not on WhatsApp", async ({
    page,
  }) => {
    await page.route(`${DEVICE_ROUTE}/messages`, (route) =>
      route.fulfill({
        status: 422,
        json: {
          ok: false,
          error: {
            code: "NUMBER_NOT_ON_WHATSAPP",
            message: "This number isn't on WhatsApp.",
          },
        },
      }),
    );

    await sandbox.fillPhone(PHONE);
    await sandbox.fillText("Hello");
    await sandbox.send();
    await expect(sandbox.phoneNotOnWhatsApp).toBeVisible();
  });

  test("shows the offline placeholder when the groups endpoint reports offline", async ({
    page,
  }) => {
    await page.route(`${DEVICE_ROUTE}/groups`, (route) =>
      route.fulfill({
        status: 503,
        json: {
          ok: false,
          error: { code: "DEVICE_OFFLINE", message: "Device offline." },
        },
      }),
    );
    await sandbox.groupMode.click();
    await expect(sandbox.groupSelect).toContainText(
      /o dispositivo está offline|the device is offline/i,
    );
  });

  test("client validation rejects a short phone number and sends nothing", async ({
    page,
  }) => {
    const sends = await mockSends(page);
    await sandbox.fillPhone("123");
    await sandbox.fillText("Hello");
    await sandbox.send();

    await expect(sandbox.phoneInvalid).toBeVisible();
    expect(sends).toHaveLength(0);
    await expect(sandbox.previewEmpty).toBeVisible();
  });
});
