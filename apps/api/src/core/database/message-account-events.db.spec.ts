import { randomUUID } from "node:crypto";
import type { DeviceEventPayloads, DeviceEventType } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import {
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { PrismaAccountEventFeedRepository } from "@modules/activity/infrastructure/repository/prisma-account-event-feed.repository";
import { PrismaContactsRepository } from "@modules/contacts/infrastructure/repository/prisma-contacts.repository";
import { PrismaConversationsRepository } from "@modules/conversations/infrastructure/repository/prisma-conversations.repository";
import type { Prisma } from "@generated/prisma/client";
import { addWhatsAppChat } from "@test/chats";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { appendDeviceEvent } from "./append-device-event";

/** What the trigger on a device's log tells the account's (`20270205000000_chat_events`).
 *  The writers of the connector are in `account_events_test.go`. */
describe.skipIf(noTestDatabase)("what happens in a chat (Postgres)", () => {
  let device: SeededDevice;
  let chat: Awaited<ReturnType<typeof addWhatsAppChat>>;

  /** Of the chats; that they started is told elsewhere. */
  const lines = () =>
    prisma.account_event.findMany({
      where: {
        account_id: device.accountId,
        type: { startsWith: "chat.", not: "chat.started" },
      },
      orderBy: { ordinal: "asc" },
    });
  const say = (data: Partial<Prisma.messageUncheckedCreateInput> = {}) =>
    prisma.message.create({
      data: {
        account_id: device.accountId,
        device_id: device.deviceId,
        chat_id: chat.id,
        type: "INBOUND",
        content_type: "text",
        content: '{"text":"segredo"}',
        wa_message_id: randomUUID(),
        occurred_at: new Date(Date.now() - 60_000),
        ...data,
      },
    });
  const tell = <T extends DeviceEventType>(
    type: T,
    payload: DeviceEventPayloads[T],
  ) =>
    prisma.$transaction((tx) =>
      appendDeviceEvent(tx, device.deviceId, type, payload),
    );
  const ref = (messageId: string) => ({
    messageId,
    chatId: chat.id,
    chatJid: chat.jid,
    messageType: "text" as const,
  });
  const told = (messageId: string, by: string) => ({
    chatId: chat.id,
    channel: "WHATSAPP",
    deviceId: device.deviceId,
    messageId,
    messageType: "text",
    isGroup: false,
    by,
  });

  beforeEach(async () => {
    device = await seedDevice();
    chat = await addWhatsAppChat(device, `${randomUUID()}@lid`, {
      name: "Bia",
      phone: "5511988887777",
    });
  });
  afterEach(() => device.remove());

  it("a message received says whose chat it is in, and nothing of what it says", async () => {
    const { id: agentId } = await prisma.agent.create({
      data: {
        account_id: device.accountId,
        key: "sdr",
        name: "SDR",
        color: 1,
        source: "MCP",
      },
    });
    await prisma.chat.update({
      where: { id: chat.id },
      data: { assignee_agent_id: agentId },
    });
    const { id, occurred_at } = await say();
    await tell("message.received", ref(id));
    const all = await lines();
    expect(all).toEqual([
      expect.objectContaining({
        type: "chat.message_received",
        chat_id: chat.id,
        contact_id: chat.contact_id,
        deal_id: null,
        actor_user_id: null,
        actor_agent_id: null,
        source: "system",
        assignee_agent_id: agentId,
        payload: told(id, "contact"),
        occurred_at,
        seq: null,
      }),
    ]);
    expect(JSON.stringify(all[0]!.payload)).not.toMatch(/segredo|Bia|5511/);
  });

  it.each([
    [{ source: "dashboard", sent_by_user_id: "u" }, "user", "dashboard"],
    [{ source: "mcp", sent_by_agent_id: "g" }, "agent", "mcp"],
    [{ source: "api" }, "api", "api"],
    [{ source: "phone" }, "device", "system"],
  ] as const)(
    "a message sent says who sent it: %o",
    async (by, who, source) => {
      const { id } = await say({
        type: "OUTBOUND",
        status: "SERVER_ACK",
        ...by,
      });
      await tell("message.sent", { ...ref(id), origin: "pingo", outboxId: id });
      for (const status of ["DELIVERY_ACK", "READ", "PLAYED"] as const)
        await tell("message.status", { outboxId: id, status });
      const [sent, delivered, read, ...rest] = await lines();
      expect(rest).toEqual([]);
      expect(sent).toMatchObject({
        type: "chat.message_sent",
        actor_user_id: "sent_by_user_id" in by ? "u" : null,
        actor_agent_id: "sent_by_agent_id" in by ? "g" : null,
        source,
        payload: told(id, who),
      });
      // The person on the other side did these, not who sent it.
      for (const [line, type] of [
        [delivered, "chat.message_delivered"],
        [read, "chat.message_read"],
      ] as const)
        expect(line).toMatchObject({
          type,
          actor_user_id: null,
          actor_agent_id: null,
          source: "system",
          payload: told(id, who),
        });
    },
  );

  it("one not sent says why; one nobody knows about says nothing", async () => {
    const { id } = await say({
      type: "OUTBOUND",
      source: "mcp",
      sent_by_agent_id: "g",
    });
    const status = (state: "UNCERTAIN" | "FAILED", reason: string) =>
      tell("message.status", { outboxId: id, status: state, reason });
    await status("UNCERTAIN", "interrupted");
    await status("FAILED", "expired");
    expect(await lines()).toMatchObject([
      {
        type: "chat.message_failed",
        actor_agent_id: null,
        payload: { ...told(id, "agent"), reason: "expired" },
      },
    ]);
  });

  it("a change is of its author, or of the send that made it", async () => {
    const theirs = await say();
    await tell("message.updated", { ...ref(theirs.id), change: "edited" });
    const ours = await say({
      type: "OUTBOUND",
      source: "mcp",
      sent_by_agent_id: "g",
    });
    // On the phone, whoever sent it.
    await tell("message.updated", { ...ref(ours.id), change: "deleted" });
    const revoke = await say({
      type: "OUTBOUND",
      content_type: "revoke",
      source: "dashboard",
      sent_by_user_id: "u",
    });
    await tell("message.updated", {
      ...ref(ours.id),
      change: "deleted",
      outboxId: revoke.id,
    });
    // The delete itself is no message, however it goes.
    await tell("message.status", { outboxId: revoke.id, status: "FAILED" });
    expect(await lines()).toMatchObject([
      { type: "chat.message_edited", payload: told(theirs.id, "contact") },
      {
        type: "chat.message_deleted",
        actor_user_id: null,
        payload: told(ours.id, "device"),
      },
      {
        type: "chat.message_deleted",
        actor_user_id: "u",
        source: "dashboard",
        payload: told(ours.id, "user"),
      },
    ]);
  });

  it("a reaction is of who reacted, with no emoji", async () => {
    const target = await say();
    const reaction = {
      chatId: chat.id,
      chatJid: chat.jid,
      messageId: target.id,
      targetWaMessageId: target.wa_message_id!,
      sender: null,
      senderName: null,
    };
    await tell("message.reaction", { ...reaction, emoji: "👍", fromMe: false });
    const ours = {
      type: "OUTBOUND",
      content_type: "reaction",
      target_wa_message_id: target.wa_message_id,
    } as const;
    await say({
      ...ours,
      source: "mcp",
      sent_by_agent_id: "g",
      status: "SERVER_ACK",
    });
    // Not taken by WhatsApp yet: it is not the one that is told.
    await say({
      ...ours,
      source: "dashboard",
      sent_by_user_id: "u",
      status: "PENDING",
      occurred_at: new Date(),
    });
    await tell("message.reaction", { ...reaction, emoji: "", fromMe: true });
    // To a message that is not stored.
    await tell("message.reaction", {
      ...reaction,
      messageId: null,
      targetWaMessageId: "old",
      emoji: "👍",
      fromMe: false,
    });
    const all = await lines();
    expect(all).toMatchObject([
      { payload: { ...told(target.id, "contact"), removed: false } },
      {
        actor_agent_id: "g",
        source: "mcp",
        payload: { ...told(target.id, "agent"), removed: true },
      },
      { payload: { messageId: null, messageType: null, removed: false } },
    ]);
    expect(new Set(all.map(({ type }) => type))).toEqual(
      new Set(["chat.message_reacted"]),
    );
    expect(JSON.stringify(all.map(({ payload }) => payload))).not.toContain(
      "👍",
    );
  });

  it("nothing of a deleted chat, of the notifier, or that is not a message", async () => {
    const { id } = await say();
    await tell("session.status", { status: "CONNECTED" });
    await prisma.device.update({
      where: { id: device.deviceId },
      data: { is_notifier: true },
    });
    await tell("message.received", ref(id));
    await prisma.device.update({
      where: { id: device.deviceId },
      data: { is_notifier: false },
    });
    await prisma.chat.update({
      where: { id: chat.id },
      data: { deleted_at: new Date() },
    });
    await tell("message.received", ref(id));
    expect(await lines()).toEqual([]);
  });

  it("a group says that its name or its photo changed, not the first ones", async () => {
    const group = await addWhatsAppChat(device, `${randomUUID()}@g.us`);
    const set = (data: Prisma.chatUncheckedUpdateInput) =>
      prisma.chat.update({ where: { id: group.id }, data });
    const checked = { avatar_checked_at: new Date() };
    await set({ name: "Time", ...checked });
    await set({ ...checked, avatar_key: "k1" });
    await set({ name: "Time" });
    expect(await lines()).toEqual([]);
    await set({ name: "Vendas" });
    await set({ avatar_checked_at: null });
    const about = {
      chatId: group.id,
      channel: "WHATSAPP",
      deviceId: device.deviceId,
      isGroup: true,
    };
    expect(await lines()).toMatchObject([
      {
        type: "chat.updated",
        chat_id: group.id,
        contact_id: null,
        source: "system",
        payload: { ...about, fields: ["name"] },
      },
      { type: "chat.updated", payload: { ...about, fields: ["avatar"] } },
    ]);
  });

  it("an import tells of no change of a group", async () => {
    const { id } = await addWhatsAppChat(device, `${randomUUID()}@g.us`, {
      name: "Time",
    });
    await prisma.$transaction([
      // As the connector says it (`history.go`).
      prisma.$executeRaw`SELECT set_config('pingo.history_import', 'on', true)`,
      prisma.chat.update({ where: { id }, data: { name: "Vendas" } }),
    ]);
    expect(await lines()).toEqual([]);
  });

  it("a conversation deleted is told once, with who did it", async () => {
    const conversations = new PrismaConversationsRepository();
    const remove = () =>
      conversations.deleteChat(
        device.accountId,
        chat.id,
        new Date(),
        userOrigin("u"),
      );
    await remove();
    await remove();
    expect(await lines()).toMatchObject([
      {
        type: "chat.deleted",
        contact_id: chat.contact_id,
        actor_user_id: "u",
        source: "dashboard",
        payload: {
          chatId: chat.id,
          channel: "WHATSAPP",
          deviceId: device.deviceId,
          isGroup: false,
        },
      },
    ]);
  });

  it("the notifier's conversation is deleted with nobody told", async () => {
    await prisma.device.update({
      where: { id: device.deviceId },
      data: { is_notifier: true },
    });
    const other = await addWhatsAppChat(device, `${randomUUID()}@lid`);
    await new PrismaConversationsRepository().deleteChat(
      device.accountId,
      chat.id,
      new Date(),
      userOrigin("u"),
    );
    await new PrismaContactsRepository().softDelete(
      device.accountId,
      other.contact_id!,
      SYSTEM_ORIGIN,
    );
    expect(
      await prisma.chat.count({
        where: { device_id: device.deviceId, deleted_at: null },
      }),
    ).toBe(0);
    expect(await lines()).toEqual([]);
  });

  it("the ones of a message leave the log after a while, and only those", async () => {
    const { id } = await say();
    await tell("message.received", ref(id));
    await prisma.account_event.updateMany({
      where: { account_id: device.accountId },
      data: { created_at: new Date("2020-01-02T00:00:00Z") },
    });
    await tell("message.received", ref(id));
    const types = async () =>
      (
        await prisma.account_event.findMany({
          where: { chat_id: chat.id, type: { startsWith: "chat." } },
          orderBy: { ordinal: "asc" },
        })
      ).map(({ type }) => type);
    const feed = new PrismaAccountEventFeedRepository();
    expect(await types()).toEqual([
      "chat.started",
      "chat.message_received",
      "chat.message_received",
    ]);
    // What was done with an e-mail goes too; what became of a campaign stays.
    await prisma.account_event.createMany({
      data: ["email.opened", "email_campaign.started"].map((type) => ({
        id: randomUUID(),
        account_id: device.accountId,
        type,
        payload: {},
        source: "system" as const,
        occurred_at: new Date("2020-01-02T00:00:00Z"),
        created_at: new Date("2020-01-02T00:00:00Z"),
      })),
    });
    expect(await feed.purgeMessages(new Date("2020-01-03T00:00:00Z"))).toBe(2);
    expect(await types()).toEqual(["chat.started", "chat.message_received"]);
    expect(
      await prisma.account_event.findMany({
        where: {
          account_id: device.accountId,
          type: { startsWith: "email" },
        },
        select: { type: true },
      }),
    ).toEqual([{ type: "email_campaign.started" }]);
  });
});
