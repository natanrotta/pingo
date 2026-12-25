import {
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { env } from "@core/config";
import type { LiveEventDTO } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { addWhatsAppChat } from "@test/chats";
import { reactionContent } from "@core/database/save-message-reaction";
import { PrismaConversationsRepository } from "@modules/conversations/infrastructure/repository/prisma-conversations.repository";
import { PrismaPipelineGroupsRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipelines.repository";
import { PrismaHistorySyncsRepository } from "@modules/devices/infrastructure/repository/prisma-history-syncs.repository";
import type { LiveStream } from "@modules/events/domain/provider/live-events-listener.interface";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { mockLoggerProvider } from "@test/mocks";
import {
  LIVE_EVENTS_CHANNEL,
  PgLiveEventsListener,
} from "./pg-live-events.listener";

// Other specs listen too, so the connections of this one have a name.
const { application } = vi.hoisted(() => ({
  application: `spec-${Math.random().toString(36).slice(2)}`,
}));
vi.mock("@core/config", async (importOriginal) => {
  const real = await importOriginal<typeof import("@core/config")>();
  const url = new URL(real.env.DATABASE_URL);
  url.searchParams.set("application_name", application);
  return { ...real, env: { ...real.env, DATABASE_URL: url.toString() } };
});

interface Heard extends LiveStream {
  events: LiveEventDTO[];
  resyncs: number;
  ended: number;
}

const heard = (): Heard => {
  const stream: Heard = {
    events: [],
    resyncs: 0,
    ended: 0,
    send: (event) => void stream.events.push(event),
    resync: () => void stream.resyncs++,
    end: () => void stream.ended++,
  };
  return stream;
};

describe.skipIf(noTestDatabase)("PgLiveEventsListener (Postgres)", () => {
  const logger = mockLoggerProvider();
  // Two replicas of the API.
  let replicas: [PgLiveEventsListener, PgLiveEventsListener];
  let device: SeededDevice;
  let other: SeededDevice;

  const until = (check: () => Promise<void> | void, timeout = 5000) =>
    vi.waitFor(check, { timeout, interval: 10 });
  const connections = async (): Promise<number[]> => {
    const rows = await prisma.$queryRaw<{ pid: number }[]>`
      SELECT pid FROM pg_stat_activity
      WHERE application_name = ${application}
        AND query = ${`LISTEN ${LIVE_EVENTS_CHANNEL}`}`;
    return rows.map(({ pid }) => pid);
  };
  const listening = (count: number) =>
    until(async () => expect(await connections()).toHaveLength(count));
  /** Notices arrive in order: after this one, so did the earlier ones. */
  const settle = async (stream: Heard) => {
    const probe = randomUUID();
    await prisma.$executeRaw`SELECT live_event(${device.accountId}, 'device.updated', ${probe}, NULL, NULL)`;
    await until(() =>
      expect(stream.events.map((event) => event.deviceId)).toContain(probe),
    );
    stream.events = stream.events.filter((event) => event.deviceId !== probe);
  };

  /** A person chat with its contact, or a group's (`@g.us`). */
  const addChat = (jid = `${randomUUID()}@lid`) => addWhatsAppChat(device, jid);
  const addMessage = (
    chat: { id: string },
    data: {
      content_type?: "text" | "image" | "reaction";
      type?: "INBOUND" | "OUTBOUND";
      target_wa_message_id?: string;
      reply_to_message_id?: string;
      media_status?: "PENDING";
    } = {},
  ) =>
    prisma.message.create({
      data: {
        account_id: device.accountId,
        device_id: device.deviceId,
        chat_id: chat.id,
        type: data.type ?? "INBOUND",
        content_type: data.content_type ?? "text",
        content:
          data.content_type === "reaction"
            ? reactionContent("👍")
            : JSON.stringify({ text: "oi" }),
        raw: "raw",
        wa_message_id: randomUUID(),
        occurred_at: new Date(),
        ...(data.target_wa_message_id && {
          target_wa_message_id: data.target_wa_message_id,
        }),
        ...(data.reply_to_message_id && {
          reply_to_message_id: data.reply_to_message_id,
        }),
        ...(data.media_status && {
          has_media: true,
          media_status: data.media_status,
        }),
      },
    });

  beforeEach(async () => {
    vi.clearAllMocks();
    [device, other] = await Promise.all([seedDevice(), seedDevice()]);
    replicas = [
      new PgLiveEventsListener(logger),
      new PgLiveEventsListener(logger),
    ];
  });
  afterEach(async () => {
    await Promise.all(replicas.map((replica) => replica.shutdown()));
    await Promise.all([device.remove(), other.remove()]);
  });

  it("a message reaches the tabs of the account on every replica in under a second", async () => {
    const tabs = [heard(), heard()];
    const outsider = heard();
    replicas[0].subscribe(device.accountId, tabs[0]!);
    replicas[1].subscribe(device.accountId, tabs[1]!);
    replicas[1].subscribe(other.accountId, outsider);
    await listening(2);
    const chat = await addChat();

    const started = Date.now();
    const message = await addMessage(chat);
    await until(() => {
      for (const tab of tabs) {
        expect(tab.events).toContainEqual({
          type: "message.created",
          deviceId: device.deviceId,
          chatId: chat.id,
          messageId: message.id,
          direction: "inbound",
        });
      }
    }, 1000);

    expect(Date.now() - started).toBeLessThan(1000);
    expect(outsider.events).toEqual([]);
  });

  it("tells what the dashboard shows of a message, and nothing else", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const chat = await addChat();
    const message = await addMessage(chat, { type: "OUTBOUND" });
    await settle(tab);
    tab.events = [];

    // The daily cleanup and the read receipt of an inbound message.
    await prisma.message.update({
      where: { id: message.id },
      data: { raw: null, read_at: new Date() },
    });
    await settle(tab);
    expect(tab.events).toEqual([]);

    await prisma.message.update({
      where: { id: message.id },
      data: { status: "DELIVERY_ACK" },
    });
    await prisma.message.update({
      where: { id: message.id },
      data: { deleted_at: new Date(), deleted_scope: "EVERYONE" },
    });
    await settle(tab);

    expect(tab.events).toEqual([
      {
        type: "message.updated",
        deviceId: device.deviceId,
        chatId: chat.id,
        messageId: message.id,
      },
      {
        type: "message.updated",
        deviceId: device.deviceId,
        chatId: chat.id,
        messageId: message.id,
      },
    ]);
  });

  it("tells a delete for me (D9), once: every tab reads it again", async () => {
    const tabs = [heard(), heard()];
    replicas[0].subscribe(device.accountId, tabs[0]!);
    replicas[1].subscribe(device.accountId, tabs[1]!);
    await listening(2);
    const chat = await addChat();
    const message = await addMessage(chat);
    for (const tab of tabs) await settle(tab);
    for (const tab of tabs) tab.events = [];
    const conversations = new PrismaConversationsRepository();

    await expect(
      conversations.deleteForMe(
        device.accountId,
        device.deviceId,
        message.id,
        new Date(),
      ),
    ).resolves.toBe("deleted");
    // Deleting it again changes nothing, and tells nothing.
    await expect(
      conversations.deleteForMe(
        device.accountId,
        device.deviceId,
        message.id,
        new Date(),
      ),
    ).resolves.toBe("already");
    for (const tab of tabs) await settle(tab);

    // The chat's line tells too (its newest message changed): only the
    // message's own news is looked at here.
    for (const tab of tabs) {
      expect(
        tab.events.filter((event) => event.messageId === message.id),
      ).toEqual([
        {
          type: "message.updated",
          deviceId: device.deviceId,
          chatId: chat.id,
          messageId: message.id,
        },
      ]);
    }
  });

  it("a reaction we send is never told as a message: it is told as a reaction of its target, at each step", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const chat = await addChat();
    const target = await addMessage(chat);
    await settle(tab);
    tab.events = [];

    // Queued, taken by the channel, then removed: what the message shows
    // may have changed at each one.
    const reaction = await addMessage(chat, {
      type: "OUTBOUND",
      content_type: "reaction",
      target_wa_message_id: target.wa_message_id!,
      reply_to_message_id: target.id,
    });
    await prisma.message.update({
      where: { id: reaction.id },
      data: { status: "SERVER_ACK" },
    });
    await prisma.message.update({
      where: { id: reaction.id },
      data: { content: reactionContent("") },
    });
    // What the read receipts change tells nothing.
    await prisma.message.update({
      where: { id: reaction.id },
      data: { updated_at: new Date() },
    });
    const message = await addMessage(chat, { type: "OUTBOUND" });
    await prisma.message.update({
      where: { id: message.id },
      data: { status: "SERVER_ACK" },
    });
    await settle(tab);

    const reacted = {
      type: "message.reaction",
      deviceId: device.deviceId,
      chatId: chat.id,
      messageId: target.id,
    };
    const told = {
      deviceId: device.deviceId,
      chatId: chat.id,
      messageId: message.id,
    };
    expect(tab.events).toEqual([
      reacted,
      reacted,
      reacted,
      { type: "message.created", ...told, direction: "outbound" },
      { type: "message.updated", ...told },
    ]);
  });

  it("tells a reaction with the message it reacts to, found by the provider's id", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const chat = await addChat();
    const message = await addMessage(chat);
    await settle(tab);
    tab.events = [];

    // The two of one transaction are told once.
    await prisma.$transaction([
      addMessage(chat, {
        content_type: "reaction",
        target_wa_message_id: message.wa_message_id!,
      }),
      addMessage(chat, {
        content_type: "reaction",
        target_wa_message_id: message.wa_message_id!,
      }),
    ]);
    // One to a message that is not stored names none.
    await addMessage(chat, {
      content_type: "reaction",
      target_wa_message_id: "not-stored",
    });
    await settle(tab);

    const reacted = {
      type: "message.reaction",
      deviceId: device.deviceId,
      chatId: chat.id,
    };
    expect(tab.events).toEqual([
      { ...reacted, messageId: message.id },
      { ...reacted, messageId: null },
    ]);
  });

  it("tells when the file of a message is stored, not each try of the job", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const chat = await addChat();
    const message = await addMessage(chat, {
      content_type: "image",
      media_status: "PENDING",
    });
    await settle(tab);
    tab.events = [];

    await prisma.message.update({
      where: { id: message.id },
      data: { media_attempts: 1, media_next_at: new Date() },
    });
    await prisma.message.update({
      where: { id: message.id },
      data: { media_status: "STORED", media_key: "k", media_next_at: null },
    });
    await settle(tab);

    expect(tab.events).toEqual([
      {
        type: "media.updated",
        deviceId: device.deviceId,
        chatId: chat.id,
        messageId: message.id,
      },
    ]);
  });

  // A person's name is the contact's (`contact_live`); a group's, the chat's.
  it("tells a chat that was read or renamed, not one that got a message", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const chat = await addChat(`${randomUUID()}@g.us`);
    await addMessage(chat);
    await settle(tab);
    tab.events = [];

    await prisma.chat.update({
      where: { id: chat.id },
      data: { unread_count: { increment: 1 } },
    });
    await settle(tab);
    expect(tab.events).toEqual([]);

    await prisma.chat.update({
      where: { id: chat.id },
      data: { unread_count: 0 },
    });
    await prisma.chat.update({
      where: { id: chat.id },
      data: { name: "Ana" },
    });
    await settle(tab);

    const updated = {
      type: "chat.updated",
      deviceId: device.deviceId,
      chatId: chat.id,
      messageId: null,
    };
    expect(tab.events).toEqual([updated, updated]);
  });

  // No trigger watches who a chat is with: the repository's writes tell it.
  it("tells the chat whose assignee changed, and only when it changed", async () => {
    const conversations = new PrismaConversationsRepository();
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const [chat, second] = [await addChat(), await addChat()];
    const user = await prisma.user.create({
      data: {
        memberships: {
          create: { account_id: device.accountId, role: "ADMIN" },
        },
        account_id: device.accountId,
        name: "Ana",
        email: `${randomUUID()}@example.com`,
      },
    });
    const agent = await prisma.agent.create({
      data: {
        account_id: device.accountId,
        key: randomUUID(),
        name: "Vendas",
        source: "DASHBOARD",
      },
    });
    await settle(tab);
    tab.events = [];
    const updated = (chatId: string) => ({
      type: "chat.updated",
      deviceId: device.deviceId,
      chatId,
      messageId: null,
    });
    const toAgent = { type: "agent", agentId: agent.id } as const;

    await conversations.setAssignee(
      device.accountId,
      chat.id,
      toAgent,
      SYSTEM_ORIGIN,
    );
    // Already so: nothing to tell.
    await conversations.setAssignee(
      device.accountId,
      chat.id,
      toAgent,
      SYSTEM_ORIGIN,
    );
    await conversations.claimChatForAgent(device.accountId, chat.id, agent.id);
    await settle(tab);
    expect(tab.events).toEqual([updated(chat.id)]);

    tab.events = [];
    await conversations.claimChatForAgent(
      device.accountId,
      second.id,
      agent.id,
    );
    await settle(tab);
    expect(tab.events).toEqual([updated(second.id)]);

    tab.events = [];
    await conversations.releaseAgentChats(
      device.accountId,
      agent.id,
      userOrigin(user.id),
    );
    await settle(tab);
    expect(tab.events).toHaveLength(2);
    expect(tab.events).toEqual(
      expect.arrayContaining([updated(chat.id), updated(second.id)]),
    );
  });

  it("tells the chat of a group whose photo changed", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const chat = await addChat(`${randomUUID()}@g.us`);
    await settle(tab);
    tab.events = [];

    // Only checked, the same photo: nothing to show.
    await prisma.chat.update({
      where: { id: chat.id },
      data: { avatar_checked_at: new Date() },
    });
    await settle(tab);
    expect(tab.events).toEqual([]);

    await prisma.chat.update({
      where: { id: chat.id },
      data: { avatar_key: `avatars/${randomUUID()}` },
    });
    await settle(tab);
    expect(tab.events).toEqual([
      {
        type: "chat.updated",
        deviceId: device.deviceId,
        chatId: chat.id,
        messageId: null,
      },
    ]);
  });

  // The phone or username a channel gives the person is shown with the chat.
  it("tells the chats of a person who got a phone or a username", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const chat = await addChat();
    await settle(tab);
    tab.events = [];

    await prisma.messaging_identity.create({
      data: {
        account_id: device.accountId,
        contact_id: chat.contact_id!,
        channel: "WHATSAPP_WEB",
        identifier_type: "PHONE",
        external_id: "5511999990000",
      },
    });
    // Of another channel: no chat of this device shows it.
    await prisma.messaging_identity.create({
      data: {
        account_id: device.accountId,
        contact_id: chat.contact_id!,
        channel: "INSTAGRAM",
        identifier_type: "IG_USERNAME",
        external_id: "ana",
      },
    });
    await settle(tab);
    expect(tab.events).toEqual([
      {
        type: "chat.updated",
        deviceId: device.deviceId,
        chatId: chat.id,
        messageId: null,
      },
    ]);
  });

  it("tells the profile of a device and a refresh that starts or ends", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const updated = {
      type: "device.updated",
      deviceId: device.deviceId,
      chatId: null,
      messageId: null,
    };
    const change = async (data: object) => {
      await prisma.device.update({ where: { id: device.deviceId }, data });
      await settle(tab);
      const events = tab.events;
      tab.events = [];
      return events;
    };

    expect(await change({ profile_requested_at: new Date() })).toEqual([
      updated,
    ]);
    // Asked again while it runs: the screen shows nothing new.
    expect(await change({ profile_requested_at: new Date() })).toEqual([]);
    expect(
      await change({
        profile_requested_at: null,
        profile_checked_at: new Date(),
        profile_name: "Loja",
        avatar_key: `avatars/${randomUUID()}`,
      }),
    ).toEqual([updated]);
  });

  it("tells the progress of an import, with its numbers", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const syncs = new PrismaHistorySyncsRepository();
    const id = randomUUID();
    await syncs.notifyInternal(device.accountId, device.deviceId, {
      id,
      status: "RUNNING",
      done: 1,
      total: 4,
      errorCode: null,
    });
    // The pairing one, written by the connector, then canceled.
    await prisma.device_whatsapp.update({
      where: { device_id: device.deviceId },
      data: {
        sync_history: true,
        history_progress: 30,
        history_progress_at: new Date(),
      },
    });
    await syncs.stopPairing(device.accountId, device.deviceId, new Date(0));
    await settle(tab);
    const progress = (
      syncId: string,
      status: string,
      done: number,
      total: number,
    ) => ({
      type: "history_sync.progress",
      deviceId: device.deviceId,
      chatId: null,
      messageId: null,
      historySync: { id: syncId, status, done, total, errorCode: null },
    });
    expect(tab.events).toEqual([
      progress(id, "RUNNING", 1, 4),
      progress(device.deviceId, "CANCELED", 30, 100),
    ]);
  });

  it("tells no message of an imported history", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const chat = await addChat();
    await settle(tab);
    tab.events = [];
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('pingo.history_import', 'on', true)`;
      await tx.message.create({
        data: {
          account_id: device.accountId,
          device_id: device.deviceId,
          chat_id: chat.id,
          type: "INBOUND",
          content_type: "text",
          content: JSON.stringify({ text: "oi" }),
          raw: "raw",
          wa_message_id: randomUUID(),
          occurred_at: new Date(),
        },
      });
    });
    await settle(tab);
    expect(tab.events).toEqual([]);
  });

  it("tells the status of a device and its removal", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    const updated = {
      type: "device.updated",
      deviceId: device.deviceId,
      chatId: null,
      messageId: null,
    };

    await prisma.device_whatsapp.update({
      where: { device_id: device.deviceId },
      data: { status: "CONNECTED" },
    });
    await settle(tab);
    expect(tab.events).toEqual([updated]);
    tab.events = [];

    await prisma.device.delete({ where: { id: device.deviceId } });
    await until(() => expect(tab.events).toEqual([updated]));
  });

  it("tells an e-mail campaign once per statement, coalesced, to every tab of the account", async () => {
    const tabs = [heard(), heard()];
    const outsider = heard();
    replicas[0].subscribe(device.accountId, tabs[0]!);
    replicas[1].subscribe(device.accountId, tabs[1]!);
    replicas[1].subscribe(other.accountId, outsider);
    await listening(2);
    // The trigger's own notices, before any coalescing: a raw LISTEN.
    const url = new URL(env.DATABASE_URL);
    url.searchParams.set("application_name", `${application}-raw`);
    const raw = new Client({ connectionString: url.toString() });
    const heardRaw: { t?: string; e?: string; d?: string }[] = [];
    raw.on("notification", ({ payload }) => {
      if (payload) heardRaw.push(JSON.parse(payload));
    });
    await raw.connect();
    await raw.query(`LISTEN ${LIVE_EVENTS_CHANNEL}`);
    const probe = async () => {
      const id = randomUUID();
      await prisma.$executeRaw`SELECT live_event(${device.accountId}, 'device.updated', ${id}, NULL, NULL)`;
      await until(() => expect(heardRaw.map((n) => n.d)).toContain(id));
    };
    try {
      const accountId = device.accountId;
      const template = await prisma.email_template.create({
        data: {
          account_id: accountId,
          name: "T",
          subject: "S",
          html: "<p>x</p>",
        },
      });
      const campaign = await prisma.email_campaign.create({
        data: { account_id: accountId, name: "C", template_id: template.id },
      });
      const people = await Promise.all(
        Array.from({ length: 25 }, (_, i) =>
          prisma.contact.create({
            data: { account_id: accountId, source: "MANUAL", name: `P${i}` },
          }),
        ),
      );
      const ofCampaign = () =>
        heardRaw.filter(
          (n) => n.t === "email_campaign.updated" && n.e === campaign.id,
        ).length;
      await probe();
      expect(ofCampaign()).toBe(1);

      // 25 recipients in one statement, then all of them again: one notice
      // per statement, whatever rows it touched.
      await prisma.email_campaign_recipient.createMany({
        data: people.map((person) => ({
          account_id: accountId,
          campaign_id: campaign.id,
          contact_id: person.id,
          email: "x@x.com",
        })),
      });
      await probe();
      expect(ofCampaign()).toBe(2);
      await prisma.email_campaign_recipient.updateMany({
        where: { campaign_id: campaign.id },
        data: { status: "SENT", sent_at: new Date() },
      });
      // A statement that changes no row tells nothing.
      await prisma.email_campaign_recipient.updateMany({
        where: { campaign_id: campaign.id, status: "BOUNCED" },
        data: { error: "x" },
      });
      await probe();
      expect(ofCampaign()).toBe(3);

      const told = {
        type: "email_campaign.updated",
        deviceId: null,
        chatId: null,
        messageId: null,
        campaignId: campaign.id,
      };
      const toldTo = (tab: Heard) =>
        tab.events.filter((event) => event.type === "email_campaign.updated");
      // Both replicas' tabs hear it, the last statement included (as a
      // trailing notice of its window); a burst never comes one by one
      // (the timing of the windows is the unit spec's).
      await until(() => {
        for (const tab of tabs) {
          expect(toldTo(tab).length).toBeGreaterThanOrEqual(2);
          expect(toldTo(tab).length).toBeLessThanOrEqual(3);
          expect(toldTo(tab).at(-1)).toEqual(told);
        }
      }, 3000);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      for (const tab of tabs) expect(toldTo(tab).length).toBeLessThanOrEqual(3);
      expect(outsider.events).toEqual([]);
    } finally {
      await raw.end();
    }
  });

  it("tells the deals of an origin once per statement, whoever wrote them, the contact's delete included", async () => {
    const tab = heard();
    const outsider = heard();
    replicas[0].subscribe(device.accountId, tab);
    replicas[1].subscribe(other.accountId, outsider);
    await listening(2);
    const accountId = device.accountId;
    const group = await new PrismaPipelineGroupsRepository().ensureDefault(
      accountId,
    );
    const { pipeline, stages } = await new PrismaPipelinesRepository().create(
      accountId,
      { groupId: group.id, name: "Inbound" },
    );
    const stage = stages[0]!;
    const people = await Promise.all(
      Array.from({ length: 3 }, (_, i) =>
        prisma.contact.create({
          data: { account_id: accountId, source: "MANUAL", name: `P${i}` },
        }),
      ),
    );
    const ofPipeline = () =>
      tab.events.filter(
        (event) =>
          event.type === "deal.updated" && event.pipelineId === pipeline.id,
      ).length;
    await settle(tab);
    tab.events = [];

    // Three deals in one statement, then a move of all of them: one each.
    await prisma.deal.createMany({
      data: people.map((person, i) => ({
        account_id: accountId,
        pipeline_id: pipeline.id,
        stage_id: stage.id,
        contact_id: person.id,
        position: `a${i}`,
      })),
    });
    await settle(tab);
    expect(ofPipeline()).toBe(1);
    await prisma.deal.updateMany({
      where: { pipeline_id: pipeline.id },
      data: { stage_entered_at: new Date() },
    });
    await settle(tab);
    expect(ofPipeline()).toBe(2);

    // The contact's delete (the `contact_deals` trigger) takes its deal.
    await prisma.contact.update({
      where: { id: people[0]!.id },
      data: { deleted_at: new Date() },
    });
    await settle(tab);
    expect(ofPipeline()).toBe(3);
    expect(
      await prisma.deal.count({ where: { pipeline_id: pipeline.id } }),
    ).toBe(2);
    expect(tab.events.at(-1)).toEqual({
      type: "deal.updated",
      deviceId: null,
      chatId: null,
      messageId: null,
      pipelineId: pipeline.id,
    });
    expect(outsider.events).toEqual([]);
  });

  it("asks the streams to read again once it listens: what came before it never arrives", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);
    await until(() => expect(tab.resyncs).toBe(1));
    const [pid] = await connections();

    await prisma.$queryRaw`SELECT pg_terminate_backend(${pid!}::int)`;

    await until(() => expect(tab.resyncs).toBe(2), 8000);
    await listening(1);
    await settle(tab);
  });

  it("ends every stream when it shuts down", async () => {
    const tab = heard();
    replicas[0].subscribe(device.accountId, tab);
    await listening(1);

    await replicas[0].shutdown();

    expect(tab.ended).toBe(1);
    expect(replicas[0].count(device.accountId)).toBe(0);
    await listening(0);
  });

  it("ends at once a stream that comes after the shutdown", async () => {
    await replicas[0].shutdown();
    const late = heard();

    replicas[0].subscribe(device.accountId, late);

    expect(late.ended).toBe(1);
    expect(replicas[0].count(device.accountId)).toBe(0);
  });
});
