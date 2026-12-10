import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { FakeWhatsAppGateway } from "@modules/devices/test/fake-whatsapp.gateway";
import { InMemoryDeviceEventsRepository } from "@modules/events/test/in-memory-device-events.repository";
import { InMemoryOutboxRepository } from "@modules/messaging/test/in-memory-outbox.repository";
import type { AccountLanguageService } from "@modules/public-api/application/service/account-language.service";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher } from "@test/mocks";
import { NoticeChannel } from "./notice.channel";

const ACCOUNT = "account-1";
const NOTIFIER = "notifier-1";
const PHONE = "5511999990000";
const JID = `${PHONE}@s.whatsapp.net`;
const EXPIRES = new Date("2026-12-08T13:00:00Z");

const setup = () => {
  const conversations = new InMemoryConversationsRepository(ACCOUNT);
  const outbox = new InMemoryOutboxRepository();
  const events = new InMemoryDeviceEventsRepository();
  const gateway = new FakeWhatsAppGateway();
  const channel = new NoticeChannel(
    conversations,
    outbox,
    events,
    gateway,
    fakeContentCipher(),
    { of: async () => "pt-BR" } as unknown as AccountLanguageService,
  );
  const send = (key = "key-1", text = "Olá") =>
    channel.send({
      accountId: ACCOUNT,
      deviceId: NOTIFIER,
      phone: PHONE,
      text,
      key,
      expiresAt: EXPIRES,
    });
  /** A message arrives at the notifier, with its event. */
  const receive = (
    overrides: Parameters<typeof conversations.addMessage>[0] | object = {},
  ) => {
    const message = conversations.addMessage({
      deviceId: NOTIFIER,
      chatJid: JID,
      ...overrides,
    });
    const { chatId, chatJid, type } = message.toJSON();
    events.append(NOTIFIER, "message.received", {
      messageId: message.id,
      chatId,
      chatJid,
      messageType: type,
    });
    return message;
  };
  const read = (cursor = 0, limit = 50) =>
    channel.readInbound({
      accountId: ACCOUNT,
      deviceId: NOTIFIER,
      cursor,
      limit,
    });
  return {
    conversations,
    outbox,
    events,
    gateway,
    channel,
    send,
    receive,
    read,
  };
};

describe("NoticeChannel", () => {
  it("queues a text from the notifier, to the number as WhatsApp addresses it", async () => {
    const { send, outbox, gateway } = setup();
    gateway.recipients.set(PHONE, {
      jid: "551199990000@s.whatsapp.net",
      phone: "551199990000",
    });

    const sent = await send();

    expect(sent.phone).toBe("551199990000");
    const queued = await outbox.findByIdempotencyKey(NOTIFIER, "key-1");
    expect(queued?.id).toBe(sent.messageId);
    expect(queued?.toJSON()).toMatchObject({ status: "PENDING" });
    expect(outbox.extras.get(sent.messageId)?.stored).toEqual({
      type: "text",
      content: { text: "Olá" },
    });
  });

  it("counts in no first-contact limit and belongs to no user", async () => {
    const { send, outbox, gateway } = setup();
    gateway.recipients.set(PHONE, { jid: JID, phone: PHONE });
    const enqueue = vi.spyOn(outbox, "enqueue");
    await send();
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        deviceId: NOTIFIER,
        toJid: JID,
        type: "text",
        sentByUserId: null,
        firstContact: null,
        expiresAt: EXPIRES,
      }),
    );
  });

  it("asked twice with the same key, it goes once", async () => {
    const { send, gateway } = setup();
    gateway.recipients.set(PHONE, { jid: JID, phone: PHONE });
    const first = await send();
    const second = await send();
    expect(second.messageId).toBe(first.messageId);
    expect(
      gateway.calls.filter((call) => call.startsWith("resolveRecipient")),
    ).toHaveLength(1);
  });

  it("uses the chat it already has with the number, without asking WhatsApp", async () => {
    const { send, conversations, gateway } = setup();
    conversations.addChat({ deviceId: NOTIFIER, jid: JID, phone: PHONE });
    expect((await send()).phone).toBe(PHONE);
    expect(gateway.calls).toEqual([]);
  });

  it("refuses a number that is not on WhatsApp", async () => {
    const { send, outbox } = setup();
    await expect(send()).rejects.toMatchObject({
      code: ErrorCodes.NUMBER_NOT_ON_WHATSAPP,
    });
    expect(await outbox.findByIdempotencyKey(NOTIFIER, "key-1")).toBeNull();
  });

  it("reads the texts that arrived, oldest first, with who wrote them", async () => {
    const { conversations, receive, read } = setup();
    conversations.addChat({ deviceId: NOTIFIER, jid: JID, phone: PHONE });
    const at = new Date("2026-12-08T12:00:00Z");
    const first = receive({ content: { text: " SIM " }, sentAt: at });
    const second = receive({ content: { text: "não" } });

    expect(await read()).toEqual({
      messages: [
        {
          messageId: first.id,
          phone: PHONE,
          text: "SIM",
          at,
          quotedMessageId: null,
        },
        expect.objectContaining({ messageId: second.id, text: "não" }),
      ],
      cursor: 2,
      hasMore: false,
    });
    expect(await read(2)).toEqual({ messages: [], cursor: 2, hasMore: false });
  });

  it("takes the phone from the chat's id when the chat has none", async () => {
    const { receive, read } = setup();
    receive({ content: { text: "SIM" } });
    expect((await read()).messages[0]?.phone).toBe(PHONE);
  });

  it("names nobody for a chat whose id is no phone", async () => {
    const { receive, read } = setup();
    receive({ chatJid: "123456@lid", content: { text: "SIM" } });
    expect((await read()).messages[0]?.phone).toBeNull();
  });

  it("skips groups, what is no text, what the notifier sent and other events, and still moves on", async () => {
    const { receive, read, events } = setup();
    receive({ chatJid: "120363@g.us", content: { text: "SIM" } });
    receive({ type: "image", content: {} });
    receive({ fromMe: true, content: { text: "SIM" } });
    events.append(NOTIFIER, "session.status", { status: "CONNECTED" } as never);
    expect(await read()).toEqual({ messages: [], cursor: 4, hasMore: false });
  });

  it("finds the notice an answer quotes", async () => {
    const { conversations, receive, read } = setup();
    const notice = conversations.addMessage({
      deviceId: NOTIFIER,
      chatJid: JID,
      fromMe: true,
      waMessageId: "WA-NOTICE",
    });
    receive({ content: { text: "SIM", quotedWaMessageId: "WA-NOTICE" } });
    receive({ content: { text: "SIM", quotedWaMessageId: "WA-UNKNOWN" } });

    const { messages } = await read();
    expect(messages.map(({ quotedMessageId }) => quotedMessageId)).toEqual([
      notice.id,
      null,
    ]);
  });

  it("reads a page at a time", async () => {
    const { receive, read } = setup();
    for (let index = 0; index < 3; index++) {
      receive({ content: { text: `m${index}` } });
    }
    const page = await read(0, 2);
    expect(page).toMatchObject({ cursor: 2, hasMore: true });
    expect(page.messages).toHaveLength(2);
    expect((await read(2, 2)).messages.map(({ text }) => text)).toEqual(["m2"]);
  });

  it("reads nothing of another account's device", async () => {
    const { receive, channel } = setup();
    receive({ content: { text: "SIM" } });
    const page = await channel.readInbound({
      accountId: "other",
      deviceId: NOTIFIER,
      cursor: 0,
      limit: 50,
    });
    expect(page.messages).toEqual([]);
  });
});
