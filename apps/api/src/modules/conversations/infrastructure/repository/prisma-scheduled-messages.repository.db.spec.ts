import { releaseMemberWork } from "@core/database/active-member";
import {
  agentOrigin,
  type AssigneeTarget,
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { env } from "@core/config";
import { prisma } from "@core/database/prisma/prisma-client";
import { addWhatsAppChat } from "@test/chats";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { PrismaScheduledMessagesRepository } from "./prisma-scheduled-messages.repository";

describe.skipIf(noTestDatabase)("PrismaScheduledMessagesRepository", () => {
  const sut = new PrismaScheduledMessagesRepository();
  const NOW = new Date("2026-12-08T12:00:00.000Z");
  const AT = new Date("2026-12-08T13:00:00.000Z");
  const plus = (ms: number) => new Date(NOW.getTime() + ms);
  let device: SeededDevice;
  let chatId: string;
  let userId: string;

  beforeEach(async () => {
    device = await seedDevice();
    const chat = await addWhatsAppChat(device, `${randomUUID()}@lid`, {
      name: "Ana",
    });
    chatId = chat.id;
    const user = await prisma.user.create({
      data: {
        memberships: {
          create: { account_id: device.accountId, role: "ADMIN" },
        },
        account_id: device.accountId,
        name: "db spec",
        email: `${randomUUID()}@example.com`,
      },
    });
    userId = user.id;
  });
  afterEach(() => device.remove());

  const data = (
    overrides: {
      body?: string;
      scheduledAt?: Date;
      author?: NonNullable<AssigneeTarget>;
      aiActionId?: string;
      cancelOnReply?: boolean;
    } = {},
  ) => ({
    accountId: device.accountId,
    chatId,
    deviceId: device.deviceId,
    author: { type: "user" as const, userId },
    cancelOnReply: false,
    body: "Bom dia!",
    scheduledAt: AT,
    ...overrides,
  });
  const create = async (overrides: Parameters<typeof data>[0] = {}) => {
    const saved = await sut.create(data(overrides), 20);
    if (!saved) throw new Error("not saved");
    return saved;
  };
  const row = (id: string) =>
    prisma.scheduled_message.findUniqueOrThrow({ where: { id } });

  const told = () =>
    prisma.account_event.findMany({
      where: {
        account_id: device.accountId,
        type: { startsWith: "scheduled_message." },
      },
      orderBy: { created_at: "asc" },
    });

  it("returns chats to the queue and requires manual action on removed authors' schedules", async () => {
    const saved = await create();
    await prisma.chat.update({
      where: { id: chatId },
      data: { assignee_user_id: userId },
    });
    await prisma.$transaction((tx) =>
      releaseMemberWork(tx, device.accountId, userId, SYSTEM_ORIGIN),
    );
    expect(await row(saved.id)).toMatchObject({
      status: "FAILED",
      error: "MEMBERSHIP_REVOKED",
    });
    expect(await sut.claimDueInternal(saved.id, AT, AT)).toBeNull();
    expect(
      (await prisma.chat.findUniqueOrThrow({ where: { id: chatId } }))
        .assignee_user_id,
    ).toBeNull();
  });

  it("rechecks the creator's seat before taking a scheduled job", async () => {
    const saved = await create();
    await prisma.account_membership.updateMany({
      where: { user_id: userId },
      data: { role: "USER" },
    });
    expect(await sut.claimDueInternal(saved.id, AT, AT)).toEqual({
      refused: "MEMBERSHIP_REVOKED",
    });
    expect(await row(saved.id)).toMatchObject({
      status: "FAILED",
      error: "MEMBERSHIP_REVOKED",
      claimed_at: null,
    });
  });

  it("fails what falls due while a module is off: turned back on, nothing goes", async () => {
    const saved = await create();
    await prisma.account_feature.delete({
      where: {
        account_id_key: { account_id: device.accountId, key: "WHATSAPP_QR" },
      },
    });
    // The boot asks for it too, so that it is settled.
    expect(
      (await sut.pendingInternal(100)).some((x) => x.id === saved.id),
    ).toBe(true);
    expect(await sut.claimDueInternal(saved.id, AT, AT)).toEqual({
      refused: "SCHEDULED_MESSAGE_MODULE_OFF",
    });
    await prisma.account_feature.create({
      data: { account_id: device.accountId, key: "WHATSAPP_QR" },
    });
    expect(await sut.claimDueInternal(saved.id, AT, AT)).toBeNull();
    expect(await told()).toMatchObject([
      {
        type: "scheduled_message.failed",
        payload: { reason: "SCHEDULED_MESSAGE_MODULE_OFF" },
      },
    ]);
  });
  it("saves one that waits and finds it only in its account", async () => {
    const saved = await create();
    expect(saved).toMatchObject({
      status: "SCHEDULED",
      body: "Bom dia!",
      scheduledAt: AT,
      messageId: null,
      error: null,
      claimedAt: null,
    });
    expect(await sut.findById(device.accountId, saved.id)).not.toBeNull();
    expect(await sut.findById(randomUUID(), saved.id)).toBeNull();
    expect(await sut.listOpenByChat(randomUUID(), chatId)).toEqual([]);
  });

  it("stops at the cap, however many ask at once", async () => {
    const saved = await Promise.all(
      Array.from({ length: 6 }, () => sut.create(data(), 3)),
    );
    expect(saved.filter(Boolean)).toHaveLength(3);
  });

  it("lists what waits and what failed, the earliest first", async () => {
    const late = await create({ scheduledAt: plus(3 * 3600_000) });
    const early = await create({ scheduledAt: plus(3600_000) });
    const sent = await create();
    await sut.claimDueInternal(sent.id, AT, NOW);
    await sut.settleInternal(sent.id, { status: "SENT", messageId: "m1" });
    const failed = await create({ scheduledAt: plus(2 * 3600_000) });
    await sut.claimDueInternal(failed.id, plus(2 * 3600_000), NOW);
    await sut.settleInternal(failed.id, {
      status: "FAILED",
      error: "WINDOW_CLOSED",
    });
    const listed = await sut.listOpenByChat(device.accountId, chatId);
    expect(listed.map(({ id }) => id)).toEqual([early.id, failed.id, late.id]);
  });

  it("gives the message to one job only, for exactly its time", async () => {
    const { id } = await create();
    expect(await sut.claimDueInternal(id, plus(1), NOW)).toBeNull();
    const claims = await Promise.all([
      sut.claimDueInternal(id, AT, NOW),
      sut.claimDueInternal(id, AT, NOW),
      sut.claimDueInternal(id, AT, NOW),
    ]);
    expect(claims.filter((claim) => claim && "message" in claim)).toHaveLength(
      1,
    );
    expect(
      claims.filter((claim) => claim && "busyUntil" in claim),
    ).toHaveLength(2);
    expect(await sut.claimDueInternal(id, AT, plus(60_000))).toEqual({
      busyUntil: plus(120_000),
    });
  });

  it("gives a message whose send was lost to the next job, after the lease", async () => {
    const { id } = await create();
    await sut.claimDueInternal(id, AT, NOW);
    const again = await sut.claimDueInternal(id, AT, plus(120_000));
    expect(again).toMatchObject({ message: { id } });
  });

  it("changes or cancels nothing while a job is sending it", async () => {
    const { id } = await create();
    await sut.claimDueInternal(id, AT, NOW);
    expect(
      await sut.update(device.accountId, id, { body: "x" }, 20, plus(1000)),
    ).toBe("not_editable");
    expect(
      await sut.cancel(device.accountId, id, plus(1000), SYSTEM_ORIGIN),
    ).toBe(false);
    expect(await row(id)).toMatchObject({
      status: "SCHEDULED",
      body: "Bom dia!",
    });
  });

  it("settles a claimed message, and only a claimed one", async () => {
    const { id } = await create();
    await sut.settleInternal(id, { status: "SENT", messageId: "m1" });
    expect(await row(id)).toMatchObject({ status: "SCHEDULED" });
    await sut.claimDueInternal(id, AT, NOW);
    await sut.settleInternal(id, { status: "FAILED", error: "WINDOW_CLOSED" });
    expect(await row(id)).toMatchObject({
      status: "FAILED",
      error: "WINDOW_CLOSED",
      message_id: null,
      claimed_at: null,
    });
    expect(await sut.claimDueInternal(id, AT, plus(600_000))).toBeNull();
  });

  it("puts a failed one back to waiting, within the cap", async () => {
    const failed = await create();
    await sut.claimDueInternal(failed.id, AT, NOW);
    await sut.settleInternal(failed.id, {
      status: "FAILED",
      error: "WINDOW_CLOSED",
    });
    await create();
    const later = plus(7200_000);
    expect(
      await sut.update(
        device.accountId,
        failed.id,
        { scheduledAt: later },
        1,
        NOW,
      ),
    ).toBe("limit_reached");
    expect(
      await sut.update(
        device.accountId,
        failed.id,
        { scheduledAt: later },
        2,
        NOW,
      ),
    ).toMatchObject({ status: "SCHEDULED", error: null, scheduledAt: later });
    expect(
      await sut.update(randomUUID(), failed.id, { body: "x" }, 20, NOW),
    ).toBe("not_found");
  });

  it("recovers equal-time jobs in bounded pages without repeats", async () => {
    const ids = [(await create()).id, (await create()).id].sort();
    const first = await sut.pendingInternal(1);
    const second = await sut.pendingInternal(1, first[0]);
    expect([...first, ...second].map((row) => row.id)).toEqual(ids);
    expect(await sut.pendingInternal(1, second[0])).toEqual([]);
  });

  it("cancels what waits, in its account only, and lists what still waits for the boot", async () => {
    const kept = await create();
    const canceled = await create();
    expect(await sut.cancel(randomUUID(), canceled.id, NOW, null)).toBe(false);
    expect(await sut.cancel(device.accountId, canceled.id, NOW, null)).toBe(
      true,
    );
    expect(await sut.cancel(device.accountId, canceled.id, NOW, null)).toBe(
      false,
    );
    const mine = (await sut.pendingInternal(100)).filter(({ id }) =>
      [kept.id, canceled.id].includes(id),
    );
    expect(mine).toEqual([
      { accountId: device.accountId, id: kept.id, scheduledAt: AT },
    ]);
  });

  it("refuses, in the database, a blank text and a state that contradicts itself", async () => {
    const { id } = await create();
    const write = (values: object) =>
      prisma.scheduled_message.update({ where: { id }, data: values });
    await expect(write({ body: "   " })).rejects.toThrow();
    await expect(write({ body: "a".repeat(4097) })).rejects.toThrow();
    await expect(write({ status: "SENT" })).rejects.toThrow();
    await expect(write({ status: "FAILED" })).rejects.toThrow();
    await expect(write({ error: "X" })).rejects.toThrow();
    await expect(
      write({ status: "CANCELED", claimed_at: NOW }),
    ).rejects.toThrow();
  });

  it("goes with its chat", async () => {
    const { id } = await create();
    await prisma.chat.delete({ where: { id: chatId } });
    expect(
      await prisma.scheduled_message.findUnique({ where: { id } }),
    ).toBeNull();
  });

  describe("of an agent", () => {
    let agentId: string;
    let aiActionId: string;

    beforeEach(async () => {
      const agent = await prisma.agent.create({
        data: {
          account_id: device.accountId,
          key: `sdr-${randomUUID()}`,
          name: "SDR",
          color: 2,
          source: "DASHBOARD",
        },
      });
      agentId = agent.id;
      const action = await prisma.ai_action.create({
        data: {
          account_id: device.accountId,
          agent_id: agentId,
          kind: "schedule_message",
          mode: "DIRECT",
          status: "EXECUTED",
          title: "Agendar mensagem",
          code: randomUUID().slice(0, 4),
        },
      });
      aiActionId = action.id;
      await prisma.chat.update({
        where: { id: chatId },
        data: { assignee_agent_id: agentId },
      });
      for (const key of ["AI_ACTIONS", "PUBLIC_API", "MCP"] as const) {
        await prisma.account_feature.upsert({
          where: { account_id_key: { account_id: device.accountId, key } },
          create: { account_id: device.accountId, key },
          update: {},
        });
      }
    });

    const own = (cancelOnReply = true) =>
      create({
        author: { type: "agent", agentId },
        aiActionId,
        cancelOnReply,
      });
    const timeline = async () =>
      (
        await prisma.ai_action_event.findMany({
          where: { action_id: aiActionId },
        })
      ).map(({ type, detail }) => ({ type, detail }));
    /** What whoever saves a message tells, in the same transaction. */
    const says = (type: "chat.message_received" | "chat.message_sent") =>
      prisma.account_event.create({
        data: {
          id: randomUUID(),
          account_id: device.accountId,
          type,
          chat_id: chatId,
          assignee_agent_id: agentId,
          source: "system",
          occurred_at: NOW,
          payload: { channel: "WHATSAPP", chatId, isGroup: false },
        },
      });

    it("keeps who scheduled it, and lists what waits of it", async () => {
      const saved = await own();
      await create();
      expect(saved).toMatchObject({
        author: { type: "agent", id: agentId, name: "SDR", color: 2 },
        cancelOnReply: true,
      });
      const waiting = await sut.listWaitingByAgent(
        device.accountId,
        agentId,
        10,
      );
      expect(waiting.map(({ id }) => id)).toEqual([saved.id]);
      expect(await sut.listWaitingByAgent(randomUUID(), agentId, 10)).toEqual(
        [],
      );
    });

    it("has exactly one author, in the database", async () => {
      const { id } = await own();
      const write = (values: object) =>
        prisma.scheduled_message.update({ where: { id }, data: values });
      await expect(write({ created_by_user_id: userId })).rejects.toThrow();
      await expect(write({ created_by_agent_id: null })).rejects.toThrow();
    });

    it("is called off by the answer of the person, and tells it", async () => {
      const mine = await own();
      const kept = await own(false);
      const later = plus(7200_000);
      const ofMember = await create({
        cancelOnReply: true,
        scheduledAt: later,
      });
      await says("chat.message_sent");
      expect(await row(mine.id)).toMatchObject({ status: "SCHEDULED" });

      await says("chat.message_received");
      expect(await row(mine.id)).toMatchObject({ status: "CANCELED" });
      expect(await row(ofMember.id)).toMatchObject({ status: "CANCELED" });
      expect(await row(kept.id)).toMatchObject({ status: "SCHEDULED" });
      const events = await told();
      expect(events).toHaveLength(2);
      const event = events.find(({ ai_action_id }) => ai_action_id !== null);
      expect(event).toMatchObject({
        type: "scheduled_message.canceled",
        chat_id: chatId,
        ai_action_id: aiActionId,
        assignee_agent_id: agentId,
        actor_agent_id: null,
        source: "system",
        payload: {
          chatId,
          channel: "WHATSAPP",
          deviceId: device.deviceId,
          isGroup: false,
          scheduledMessageId: mine.id,
          scheduledAt: AT.toISOString(),
          author: { type: "agent", id: agentId, name: "SDR" },
          reason: "replied",
        },
      });
      expect(
        events.find(({ ai_action_id }) => ai_action_id === null)?.payload,
      ).toMatchObject({ author: { type: "user", id: userId } });
      expect(await timeline()).toEqual([
        { type: "message_canceled", detail: { reason: "replied" } },
      ]);
    });

    it("an answer that comes while it is being sent changes nothing", async () => {
      const { id } = await own();
      await sut.claimDueInternal(id, AT, NOW);
      await says("chat.message_received");
      await sut.settleInternal(id, { status: "SENT", messageId: "m1" });
      expect(await row(id)).toMatchObject({ status: "SENT" });
      expect(await told()).toMatchObject([
        {
          type: "scheduled_message.sent",
          ai_action_id: aiActionId,
          payload: { messageId: "m1", scheduledMessageId: id },
        },
      ]);
      expect(await timeline()).toEqual([
        { type: "message_sent", detail: null },
      ]);
    });

    it("tells who canceled it; taking off one that failed says nothing more", async () => {
      const mine = await own();
      await sut.cancel(device.accountId, mine.id, NOW, agentOrigin(agentId));
      const other = await own();
      await sut.cancel(device.accountId, other.id, NOW, userOrigin(userId));
      const failed = await own();
      await sut.claimDueInternal(failed.id, AT, NOW);
      await sut.settleInternal(failed.id, {
        status: "FAILED",
        error: "WINDOW_CLOSED",
      });
      await sut.cancel(device.accountId, failed.id, NOW, userOrigin(userId));
      expect(await told()).toMatchObject([
        { actor_agent_id: agentId, payload: { reason: "canceled" } },
        { actor_user_id: userId, payload: { reason: "canceled" } },
        {
          type: "scheduled_message.failed",
          payload: { reason: "WINDOW_CLOSED" },
        },
      ]);
    });

    it("whoever has the chat open hears each change of an agent's, and none of a member's", async () => {
      const raw = new Client({ connectionString: env.DATABASE_URL });
      const heard: { t?: string; c?: string }[] = [];
      raw.on("notification", ({ payload }) => {
        if (payload?.includes(chatId)) heard.push(JSON.parse(payload));
      });
      await raw.connect();
      try {
        await raw.query("LISTEN live_events");
        const updates = async () => {
          // Its own round trip: what was notified before it has arrived.
          await raw.query("SELECT 1");
          return heard.filter(({ t }) => t === "chat.updated").length;
        };
        const mine = await own();
        await vi.waitFor(async () => expect(await updates()).toBe(1));
        await sut.update(device.accountId, mine.id, { body: "x" }, 20, NOW);
        await vi.waitFor(async () => expect(await updates()).toBe(2));
        await sut.cancel(device.accountId, mine.id, NOW, userOrigin(userId));
        await vi.waitFor(async () => expect(await updates()).toBe(3));
        const { id } = await create();
        await sut.cancel(device.accountId, id, NOW, userOrigin(userId));
        await own();
        await vi.waitFor(async () => expect(await updates()).toBe(4));
      } finally {
        await raw.end();
      }
    });

    it("does not go while a module of the agents is off", async () => {
      const { id } = await own();
      await prisma.account_feature.delete({
        where: {
          account_id_key: { account_id: device.accountId, key: "AI_ACTIONS" },
        },
      });
      expect(await sut.claimDueInternal(id, AT, NOW)).toEqual({
        refused: "SCHEDULED_MESSAGE_MODULE_OFF",
      });
    });
  });
});
