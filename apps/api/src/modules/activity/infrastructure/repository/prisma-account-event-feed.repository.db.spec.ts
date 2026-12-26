import { randomUUID } from "node:crypto";
import { ACCOUNT_EVENT_TYPES, DEVICE_TYPES } from "@pingo/shared-types";
import { appendAccountEvents } from "@core/database/append-account-event";
import { prisma } from "@core/database/prisma/prisma-client";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import {
  agentOrigin,
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { noTestDatabase } from "@test/database";
import { PrismaAccountEventFeedRepository } from "./prisma-account-event-feed.repository";

describe.skipIf(noTestDatabase)("the feed of the account (Postgres)", () => {
  const sut = new PrismaAccountEventFeedRepository();
  let accountId: string;
  let otherAccountId: string;

  const append = (data: Partial<NewAccountEvent> = {}) =>
    prisma.$transaction((tx) =>
      appendAccountEvents(tx, [
        {
          accountId,
          type: "deal.won",
          payload: {},
          origin: SYSTEM_ORIGIN,
          occurredAt: new Date(),
          ...data,
        } as NewAccountEvent,
      ]),
    );
  /** What the relay does: the positions, in the order it reads. */
  const number = async (account = accountId) => {
    const events = await sut.listUnnumbered(account, 1000);
    let seq = await sut.lastSeq(account);
    for (const { id } of events) {
      await prisma.account_event.update({
        where: { id },
        data: { seq: ++seq },
      });
    }
    await prisma.account_event_stream.upsert({
      where: { account_id: account },
      create: { account_id: account, last_seq: seq },
      update: { last_seq: seq },
    });
  };
  const all = {
    types: ACCOUNT_EVENT_TYPES,
    channels: DEVICE_TYPES,
    limit: 100,
  };
  const seqs = async (filter: Partial<Parameters<typeof sut.list>[1]> = {}) =>
    (await sut.list(accountId, { ...all, ...filter })).map(({ seq }) => seq);

  beforeEach(async () => {
    const add = (name: string) => prisma.account.create({ data: { name } });
    accountId = (await add("db spec")).id;
    otherAccountId = (await add("other")).id;
  });
  afterEach(() =>
    prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    }),
  );

  it("reads what has no position in the order it was written, by account", async () => {
    const now = Date.now();
    await append({ type: "deal.won", occurredAt: new Date(now) });
    await append({
      type: "deal.reopened",
      payload: { stageId: "s", stageName: "Stage" },
      occurredAt: new Date(now - 5000),
    } as Partial<NewAccountEvent>);
    await append({ accountId: otherAccountId });
    const events = await sut.listUnnumbered(accountId, 10);
    expect(events.map(({ type, seq }) => [type, seq])).toEqual([
      ["deal.won", null],
      ["deal.reopened", null],
    ]);
    expect(await sut.listUnnumbered(accountId, 1)).toHaveLength(1);
    expect(await sut.list(accountId, all)).toEqual([]);
    expect(await sut.lastSeq(accountId)).toBe(0);
  });

  it("pages by position with no gap and no repeat, and starts from the newest", async () => {
    for (let i = 0; i < 5; i++) await append();
    await number();
    expect(await seqs({ limit: 2 })).toEqual([4, 5]);
    expect(await seqs({ after: 0, limit: 2 })).toEqual([1, 2]);
    expect(await seqs({ after: 2, limit: 2 })).toEqual([3, 4]);
    expect(await seqs({ after: 4, limit: 2 })).toEqual([5]);
    expect(await seqs({ after: 5 })).toEqual([]);
    expect(await sut.lastSeq(accountId)).toBe(5);
    expect(await sut.list(otherAccountId, all)).toEqual([]);
  });

  it("filters by type, deal, batch and person, the merged ones included", async () => {
    const contact = async (merged_into_id: string | null = null) =>
      (
        await prisma.contact.create({
          data: {
            account_id: accountId,
            name: "Bia",
            source: "MANUAL",
            merged_into_id,
          },
        })
      ).id;
    const bia = await contact();
    const old = await contact(bia);
    const [dealId, batchId] = [randomUUID(), randomUUID()];
    await prisma.account_event.deleteMany({ where: { account_id: accountId } });
    await append({ contactId: old });
    await append({
      contactId: bia,
      dealId,
      type: "deal.reopened",
      payload: { stageId: "s", stageName: "Stage" },
    } as Partial<NewAccountEvent>);
    await append({ origin: { ...SYSTEM_ORIGIN, batchId } });
    await number();
    expect(await seqs({ after: 0, contactId: bia })).toEqual([1, 2]);
    expect(await seqs({ after: 0, contactId: old })).toEqual([1]);
    expect(await seqs({ after: 0, dealId })).toEqual([2]);
    expect(await seqs({ after: 0, batchId })).toEqual([3]);
    expect(await seqs({ after: 0, types: ["deal.reopened"] })).toEqual([2]);
  });

  it("leaves out the chats of the other channels, and tells a start once", async () => {
    const contactId = randomUUID();
    const origin = { ...SYSTEM_ORIGIN, batchId: randomUUID() };
    const start = (dealId: string, channel: string) =>
      append({
        type: "chat.started",
        payload: { by: "contact", channel, chatId: "ch" },
        contactId,
        dealId,
        origin: channel === "WHATSAPP" ? origin : SYSTEM_ORIGIN,
      } as Partial<NewAccountEvent>);
    const [first, second] = [randomUUID(), randomUUID()];
    await start(first, "WHATSAPP");
    await start(second, "WHATSAPP");
    await start(first, "INSTAGRAM");
    await number();
    expect(await seqs({ after: 0, channels: ["WHATSAPP"] })).toHaveLength(1);
    expect(await seqs({ after: 0 })).toHaveLength(2);
    // Each deal still has its own.
    for (const dealId of [first, second]) {
      expect(
        await seqs({ after: 0, dealId, channels: ["WHATSAPP"] }),
      ).toHaveLength(1);
    }
  });

  it("says who: an agent by key and name, a member by id", async () => {
    const agent = await prisma.agent.create({
      data: {
        account_id: accountId,
        key: "sdr",
        name: "SDR",
        color: 1,
        source: "MCP",
        deleted_at: new Date(),
      },
    });
    const agentWork = { type: "agent" as const, agentId: agent.id };
    await append({ origin: agentOrigin(agent.id), assignee: agentWork });
    await append({ origin: userOrigin("u1") });
    const [byAgent, byUser] = await sut.listUnnumbered(accountId, 10);
    const sdr = { type: "agent", id: agent.id, key: "sdr", name: "SDR" };
    expect(byAgent).toMatchObject({
      actor: sdr,
      source: "mcp",
      subject: { assignee: sdr },
    });
    expect(byUser).toMatchObject({ actor: { type: "user", id: "u1" } });
  });
});
