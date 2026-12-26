import type { Page, Route } from "@playwright/test";
import {
  createMockChat,
  createMockDevice,
  createMockInboxPage,
  createMockMessage,
  createMockMessagesPage,
} from "../../fixtures/test-data";

const NOW = new Date("2026-03-10T14:00:00.000Z");

const ACCOUNT = {
  id: "visual-account",
  name: "Loja da Ana",
  owner: true,
  role: "ADMIN",
  features: [
    "DEVICES",
    "DEVICE_WEBHOOKS",
    "INBOX",
    "PUBLIC_API",
    "WHATSAPP_QR",
  ],
};

export const USER = {
  id: "visual-user",
  name: "Ana Souza",
  email: "ana.souza@example.com",
  emailVerified: true,
  language: "pt-BR",
  active: ACCOUNT,
  accounts: [ACCOUNT],
  hasPassword: true,
  avatarRef: "user-01",
};

export const DEVICES = [
  createMockDevice({
    id: "visual-device-1",
    name: "Atendimento",
    identifier: "5511988887777",
    status: "CONNECTED",
    lastConnectedAt: "2026-03-10T13:40:00.000Z",
  }),
  createMockDevice({ id: "visual-device-2", name: "Vendas" }),
];

export const API_TOKENS = [
  {
    id: "visual-token",
    name: "Agente de atendimento",
    agentAccess: "all",
    agentIds: [],
    prefix: "pgo_b57c…91fe",
    createdAt: "2026-03-01T12:00:00.000Z",
    lastUsedAt: null,
  },
];

const CHATS = [
  createMockChat({
    id: "visual-chat-1",
    deviceId: DEVICES[0].id,
    jid: "beatriz@lid",
    name: "Beatriz Lima",
    lastMessageAt: "2026-03-10T13:30:00.000Z",
    lastInboundAt: "2026-03-10T13:29:00.000Z",
  }),
  createMockChat({
    id: "visual-chat-2",
    deviceId: DEVICES[0].id,
    jid: "120363000000000000@g.us",
    phone: null,
    name: "Família",
    isGroup: true,
    lastMessageAt: "2026-03-10T11:00:00.000Z",
    lastInboundAt: "2026-03-10T11:00:00.000Z",
  }),
];

/** Newest first, as the API answers. */
const MESSAGES = [
  createMockMessage({
    id: "visual-message-2",
    chatId: CHATS[0].id,
    senderName: null,
    fromMe: true,
    content: { text: "Abrimos sim, das 9h às 13h." },
    sentAt: "2026-03-10T13:30:00.000Z",
  }),
  createMockMessage({
    id: "visual-message-1",
    chatId: CHATS[0].id,
    senderName: "Beatriz Lima",
    content: { text: "Oi! Vocês abrem no sábado?" },
    sentAt: "2026-03-10T13:29:00.000Z",
  }),
];

function fulfillData(route: Route, data: unknown) {
  return route.fulfill({ json: { ok: true, data } });
}

/** Keep screenshots independent of other tests changing the shared account.
 * The E2E stack has no WhatsApp connector to create chats or online devices. */
export async function mockVisualData(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.route("**/api/auth/me", (route) => fulfillData(route, USER));
  await page.route("**/api/devices", (route) => fulfillData(route, DEVICES));

  await page.route("**/api/history-syncs**", (route) => fulfillData(route, []));
  await page.route("**/api/chats/summary", (route) =>
    fulfillData(route, { unreadChats: 0, serverTime: NOW.toISOString() }),
  );
  for (const device of DEVICES) {
    const path = `**/api/devices/${device.id}`;
    await page.route(path, (route) => fulfillData(route, device));
    await page.route(`${path}/webhook-deliveries`, (route) =>
      fulfillData(route, []),
    );
  }
}

export async function mockApiSettings(page: Page) {
  await page.route("**/api/account/api-tokens", (route) =>
    fulfillData(route, API_TOKENS),
  );
  await page.route("**/api/oauth/grants", (route) => fulfillData(route, []));
  await page.route("**/api/ai/agents", (route) => fulfillData(route, []));
}

export async function mockInbox(page: Page) {
  await page.route("**/api/chats/list", (route) =>
    fulfillData(route, {
      ...createMockInboxPage(CHATS),
      serverTime: NOW.toISOString(),
    }),
  );
  await page.route(
    `**/api/devices/${DEVICES[0].id}/chats/messages`,
    (route) => {
      const { chatId } = route.request().postDataJSON();
      return fulfillData(route, {
        ...createMockMessagesPage(
          MESSAGES.filter((message) => message.chatId === chatId),
        ),
        serverTime: NOW.toISOString(),
      });
    },
  );
}
