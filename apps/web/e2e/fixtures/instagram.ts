import type { Page, Route } from "@playwright/test";
import {
  createMockChat,
  createMockInstagramDevice,
  createMockInteraction,
  createMockInboxPage,
  createMockMessage,
  createMockMessagesPage,
} from "./test-data";

// The isolated stack has no Meta app or webhook to populate the inbox.
export const ACCOUNT = createMockInstagramDevice({
  id: "0e2e0000-0000-4000-8000-00000000a001",
  name: "Loja no Instagram",
});
export const CHAT = {
  ...createMockChat({ id: "instagram-chat", deviceId: ACCOUNT.id }),
  type: ACCOUNT.type,
  jid: null,
  phone: null,
  username: "ana.souza",
  lastInboundAt: null,
  hasPostMessages: true,
};
export const COMMENT = createMockInteraction({
  id: "0e2e0000-0000-4000-8000-00000000c001",
  deviceId: ACCOUNT.id,
  chatId: CHAT.id,
  messageId: "message-comment",
  text: "Tem no tamanho M?",
});
export const MENTION = createMockInteraction({
  id: "0e2e0000-0000-4000-8000-00000000c002",
  deviceId: ACCOUNT.id,
  chatId: CHAT.id,
  messageId: "message-mention",
  kind: "MENTION",
  occurredAt: "2026-03-10T12:00:00.000Z",
  commentId: null,
  text: "Olha que loja linda",
  canReplyInPublic: false,
  canReplyInPrivate: false,
});

const instagram = `**/api/instagram/devices/${ACCOUNT.id}`;
export const REPLY_URL = `${instagram}/interactions/${COMMENT.id}/reply`;
const messages = `**/api/devices/${ACCOUNT.id}/chats/messages`;
const DELETE_URL = `${messages}/${COMMENT.messageId}?for=me`;

const fulfill = (route: Route, data: unknown) =>
  route.fulfill({ json: { ok: true, data } });

export function mockDevices(page: Page, devices: unknown[] = [ACCOUNT]) {
  return page.route("**/api/devices", (route) => fulfill(route, devices));
}

function postMessage(interaction: typeof COMMENT) {
  return {
    ...createMockMessage({ id: interaction.messageId!, chatId: CHAT.id }),
    chatJid: null,
    waMessageId: `${interaction.kind.toLowerCase()}:${interaction.id}`,
    type: interaction.kind.toLowerCase(),
    sentAt: interaction.occurredAt,
    content: {
      text: interaction.text,
      instagram: {
        post: {
          interactionId: interaction.id,
          kind: interaction.kind,
          username: interaction.username,
          permalink: interaction.permalink,
          mediaId: interaction.mediaId,
        },
      },
    },
  };
}

export async function mockInstagramChat(page: Page, withHistory = false) {
  await mockDevices(page);
  await page.route("**/api/chats/list", (route) =>
    fulfill(route, createMockInboxPage([CHAT])),
  );
  // Meta no longer serves a preview for this post.
  await page.route(`${instagram}/posts/*/preview`, (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route(`${instagram}/interactions/by-ids`, (route) => {
    const { ids } = route.request().postDataJSON() as { ids: string[] };
    return fulfill(
      route,
      [COMMENT, MENTION].filter(({ id }) => ids.includes(id)),
    );
  });
  const comment = postMessage(COMMENT);
  let deleted = false;
  await page.route(DELETE_URL, (route) => {
    if (route.request().method() !== "DELETE")
      return route.fulfill({ status: 405 });
    deleted = true;
    return route.fulfill({ status: 204 });
  });
  await page.route(messages, (route) => {
    const { before, chatId } = route.request().postDataJSON();
    if (chatId !== CHAT.id) return route.fulfill({ status: 404 });
    if (before === "cursor-1" && withHistory)
      return fulfill(route, createMockMessagesPage([postMessage(MENTION)]));
    if (before) return route.fulfill({ status: 400 });
    const current = deleted
      ? {
          ...comment,
          content: {},
          deletedScope: "me",
          deletedAt: "2026-03-10T14:00:00.000Z",
        }
      : comment;
    return fulfill(
      route,
      createMockMessagesPage([current], {
        nextBefore: withHistory ? "cursor-1" : null,
      }),
    );
  });
}
