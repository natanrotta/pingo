import { type Page } from "@playwright/test";
import { test, expect } from "../../fixtures/auth.fixture";
import {
  createMockChat,
  createMockDevice,
  createMockInboxPage,
  createMockMessage,
  createMockMessagesPage,
} from "../../fixtures/test-data";
import { InboxPage } from "../../pages/conversations/InboxPage.page";

/**
 * Reading and answering a conversation.
 *
 * Only the connector writes chats and messages, and the e2e stack runs without
 * it (`WHATSAPP_ENABLED=false`). So the device, its chat and the send are
 * answered here: no real-backend path can create them.
 */
const DEVICE_ID = "e2e-inbox-device";
const CHAT = createMockChat({ id: "e2e-inbox-chat", deviceId: DEVICE_ID });
/** Newest first, as the API answers. */
const createMessages = (count: number) =>
  Array.from({ length: count }, (_, index) => {
    const number = count - index;
    return createMockMessage({
      id: `message-${number}`,
      chatId: CHAT.id,
      content: { text: `Mensagem número ${number}` },
      sentAt: new Date(Date.UTC(2026, 2, 10, 12, number)).toISOString(),
    });
  });
const MESSAGES = createMessages(30);

async function mockInbox(page: Page, status: "CONNECTED" | "LOGGED_OUT") {
  const device = createMockDevice({
    id: DEVICE_ID,
    name: "Atendimento",
    identifier: "5511999990000",
    status,
  });
  const routes: [string, unknown][] = [
    ["**/api/devices", [device]],
    ["**/api/chats/list", createMockInboxPage([CHAT])],
    [
      `**/api/devices/${DEVICE_ID}/chats/messages`,
      createMockMessagesPage(MESSAGES),
    ],
  ];
  for (const [url, data] of routes) {
    await page.route(url, (route) =>
      route.fulfill({ json: { ok: true, data } }),
    );
  }
}

test.describe("Inbox Reply", () => {
  let inboxPage: InboxPage;

  test.beforeEach(({ page }) => {
    inboxPage = new InboxPage(page);
  });

  test("opens at the newest message, in reading order", async ({ page }) => {
    await mockInbox(page, "CONNECTED");
    await inboxPage.goto();
    await inboxPage.openChat(CHAT.name);

    await expect(
      inboxPage.thread.getByText("Mensagem número 30", { exact: true }),
    ).toBeInViewport();
    await expect(
      inboxPage.thread.getByText("Mensagem número 1", { exact: true }),
    ).not.toBeInViewport();

    // Only the rows near the viewport are mounted. Read every message
    // in order, scrolling through the virtualized conversation.
    await inboxPage.scrollToOldest();
    let previous: string | undefined;
    for (const { content } of [...MESSAGES].reverse()) {
      const text = inboxPage.thread.getByText(content.text, { exact: true });
      await text.scrollIntoViewIfNeeded();
      await expect(text).toBeInViewport();
      if (previous) {
        await expect(inboxPage.thread.getByTestId("chat-row")).toContainText([
          previous,
          content.text,
        ]);
      }
      previous = content.text;
    }
  });

  test("shows the reactions under their message, never as a message", async ({
    page,
  }) => {
    await mockInbox(page, "CONNECTED");
    const reactedAt = "2026-03-10T13:05:00.000Z";
    await page.route(`**/api/devices/${DEVICE_ID}/chats/messages`, (route) =>
      route.fulfill({
        json: {
          ok: true,
          data: createMockMessagesPage([
            createMockMessage({
              id: "message-reacted",
              chatId: CHAT.id,
              content: { text: "Pode ser amanhã?" },
              reactions: [
                { emoji: "👍", fromMe: false, senderName: "Ana", reactedAt },
                { emoji: "👍", fromMe: true, senderName: null, reactedAt },
                { emoji: "❤️", fromMe: false, senderName: "Ana", reactedAt },
              ],
            }),
          ]),
        },
      }),
    );
    await inboxPage.goto();
    await inboxPage.openChat(CHAT.name);

    const message = inboxPage.thread.getByTestId("chat-bubble");
    await expect(message).toHaveCount(1);
    const reactions = message.getByTestId("bubble-reactions");
    await expect(reactions).toHaveText("👍2❤️");
    await expect(reactions).toHaveAccessibleName(/👍 2 ❤️/);
    await expect(reactions).toHaveAttribute("title", /Ana/);
  });

  test("scrolling up loads the older messages, 20 at a time", async ({
    page,
  }) => {
    await mockInbox(page, "CONNECTED");
    await page.setViewportSize({ width: 1280, height: 520 });
    // Leave more than the virtualizer's overscan in each page so that
    // loading an older page requires an actual scroll.
    const messages = createMessages(50).map((message) => ({
      ...message,
      content: {
        text: message.content.text + "\nSegunda linha",
      },
    }));
    // Hover and navigation can both request the same first page.
    const offsets = new Set<number>();
    await page.route(`**/api/devices/${DEVICE_ID}/chats/messages`, (route) => {
      const { chatId, before, limit } = route.request().postDataJSON() as {
        chatId: string;
        before?: string;
        limit: number;
      };
      expect(chatId).toBe(CHAT.id);
      expect(limit).toBe(20);
      const start = Number(before ?? 0);
      offsets.add(start);
      const end = start + limit;
      return route.fulfill({
        json: {
          ok: true,
          data: createMockMessagesPage(messages.slice(start, end), {
            nextBefore: end < messages.length ? String(end) : null,
          }),
        },
      });
    });
    await inboxPage.goto();
    await inboxPage.openChat(CHAT.name);

    const message = (number: number) =>
      inboxPage.messageWith(new RegExp(`Mensagem número ${number}\\b`));
    await expect(message(50)).toBeInViewport();
    expect([...offsets]).toEqual([0]);
    for (const [oldest, offset] of [
      [31, 20],
      [11, 40],
    ]) {
      const height = await inboxPage.thread.evaluate((el) => el.scrollHeight);
      // Initial measurement can move the virtual scroller back to the end.
      // Stop scrolling as soon as it requests the page, before it is prepended.
      await expect
        .poll(async () => {
          if (!offsets.has(offset)) await inboxPage.scrollToOldest();
          return offsets.has(offset);
        })
        .toBe(true);
      await expect
        .poll(() => inboxPage.thread.evaluate((el) => el.scrollHeight))
        .toBeGreaterThan(height);
      // What was on screen stays there. A scroll stuck at the top would show
      // the new page, and load every other one in a row.
      await expect(message(oldest)).toBeInViewport();
      await expect(message(Math.max(1, oldest - 20))).not.toBeInViewport();
    }
    await inboxPage.scrollToOldest();
    await expect(message(1)).toBeInViewport();
    expect([...offsets]).toEqual([0, 20, 40]);
  });

  test("shows the device of each chat, and filters by one", async ({
    page,
  }) => {
    const devices = ["Vendas", "Suporte"].map((name) =>
      createMockDevice({ id: `e2e-${name}`, name, status: "CONNECTED" }),
    );
    await page.route("**/api/devices", (route) =>
      route.fulfill({ json: { ok: true, data: devices } }),
    );
    await page.route("**/api/chats/list", (route) => {
      const { deviceIds } = route.request().postDataJSON() as {
        deviceIds?: string[];
      };
      const data = devices
        .filter(({ id }) => !deviceIds?.length || deviceIds.includes(id))
        .map(({ id }) => ({ ...CHAT, id: `chat-${id}`, deviceId: id }));
      return route.fulfill({
        json: { ok: true, data: createMockInboxPage(data) },
      });
    });
    await inboxPage.goto();

    await expect(inboxPage.chatOf("Vendas")).toBeVisible();
    await expect(inboxPage.chatOf("Suporte")).toBeVisible();
    await inboxPage.filterByDevice("Suporte");
    await expect(inboxPage.chatOf("Vendas")).toBeHidden();
    await expect(inboxPage.chatOf("Suporte")).toBeVisible();
  });

  // ── Negative path ──────────────────────────────────────────────────────
  test("a failed reply stays on screen, and the retry cannot send it twice", async ({
    page,
  }) => {
    await mockInbox(page, "CONNECTED");
    await page.route(`**/api/devices/${DEVICE_ID}/messages/reply-1`, (route) =>
      route.fulfill({
        json: {
          ok: true,
          data: {
            messageId: "reply-1",
            chatId: CHAT.id,
            status: "PENDING",
            failureReason: null,
          },
        },
      }),
    );
    const keys: (string | undefined)[] = [];
    await page.route(`**/api/devices/${DEVICE_ID}/messages`, async (route) => {
      keys.push(route.request().headers()["idempotency-key"]);
      // Lose both the first answer and the automatic retry. The manual
      // retry must still use the same key, even if the send was accepted.
      if (keys.length <= 2) return route.abort("connectionreset");
      return route.fulfill({
        status: 202,
        json: {
          ok: true,
          data: {
            messageId: "reply-1",
            chatId: CHAT.id,
            status: "PENDING",
            recipient: { jid: CHAT.jid, phone: CHAT.phone, name: CHAT.name },
          },
        },
      });
    });
    await inboxPage.goto();
    await inboxPage.openChat(CHAT.name);

    await inboxPage.reply("Abrimos às 9h");
    await expect(inboxPage.replyInput).toHaveValue("");
    await inboxPage.retryButton.click();
    const sent = inboxPage.messageWith("Abrimos às 9h");
    await expect(
      sent.getByRole("img", { name: /enviando|pending|sending/i }),
    ).toBeVisible();

    await expect.poll(() => keys.length).toBe(3);
    expect(keys[0]).toBeTruthy();
    expect(new Set(keys).size).toBe(1);
    await expect(sent).toHaveCount(1);
  });

  test("a number that was unlinked cannot send, and says so", async ({
    page,
  }) => {
    await mockInbox(page, "LOGGED_OUT");
    await inboxPage.goto();
    await inboxPage.openChat(CHAT.name);

    await expect(inboxPage.blockedNotice).toBeVisible();
    await expect(inboxPage.replyInput).toBeDisabled();
    await expect(inboxPage.sendButton).toBeDisabled();
  });
});
