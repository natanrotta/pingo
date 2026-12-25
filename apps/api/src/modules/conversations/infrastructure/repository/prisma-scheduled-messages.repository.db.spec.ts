import { releaseMemberWork } from "@core/database/active-member";
import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { randomUUID } from "node:crypto";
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

  const data = (overrides: { body?: string; scheduledAt?: Date } = {}) => ({
    accountId: device.accountId,
    chatId,
    deviceId: device.deviceId,
    createdByUserId: userId,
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
    expect(await sut.claimDueInternal(saved.id, AT, AT)).toBeNull();
    expect((await row(saved.id)).claimed_at).toBeNull();
  });

  it("does not claim or restart messages of a disabled channel", async () => {
    const saved = await create();
    await prisma.account_feature.delete({
      where: {
        account_id_key: { account_id: device.accountId, key: "WHATSAPP_QR" },
      },
    });
    expect(await sut.claimDueInternal(saved.id, AT, AT)).toBeNull();
    expect(
      (await sut.pendingInternal(100)).some((x) => x.id === saved.id),
    ).toBe(false);
    expect((await row(saved.id)).claimed_at).toBeNull();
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
    expect(await sut.cancel(device.accountId, id, plus(1000))).toBe(false);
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
    expect(await sut.cancel(randomUUID(), canceled.id, NOW)).toBe(false);
    expect(await sut.cancel(device.accountId, canceled.id, NOW)).toBe(true);
    expect(await sut.cancel(device.accountId, canceled.id, NOW)).toBe(false);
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
});
