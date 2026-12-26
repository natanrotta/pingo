import { randomUUID } from "node:crypto";
import {
  ACCOUNT_EVENT_TYPES,
  DEVICE_TYPES,
  type DeviceType,
} from "@pingo/shared-types";
import { appendAccountEvents } from "@core/database/append-account-event";
import { prisma } from "@core/database/prisma/prisma-client";
import { sqlStateOf } from "@core/database/prisma/prisma-error-mapper";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import {
  agentOrigin,
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { noTestDatabase } from "@test/database";
import { PrismaAccountEventsRepository } from "./prisma-account-events.repository";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 8, 10, minute));

describe.skipIf(noTestDatabase)("account events (Postgres)", () => {
  const events = new PrismaAccountEventsRepository();
  let accountId: string;
  let otherAccountId: string;
  const dealId = randomUUID();

  const append = (...added: NewAccountEvent[]) =>
    prisma.$transaction((tx) => appendAccountEvents(tx, added));
  const won = (overrides: Partial<NewAccountEvent> = {}): NewAccountEvent =>
    ({
      accountId,
      dealId,
      type: "deal.won",
      payload: {},
      origin: SYSTEM_ORIGIN,
      occurredAt: at(0),
      ...overrides,
    }) as NewAccountEvent;
  const newContact = async (account = accountId) =>
    (
      await prisma.contact.create({
        data: { account_id: account, name: "Ana", source: "MANUAL" },
      })
    ).id;

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
    otherAccountId = (await prisma.account.create({ data: { name: "other" } }))
      .id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
  });

  it("keeps everything an event says, and defaults what it does not", async () => {
    await append(
      won({
        pipelineId: "p1",
        contactId: "c1",
        chatId: "chat-1",
        campaignId: "camp-1",
        assignee: { type: "agent", agentId: "ag-1" },
        origin: { ...agentOrigin("ag-1"), aiActionId: "act", batchId: "b" },
      }),
      {
        accountId,
        type: "contact.deleted",
        payload: {},
        origin: SYSTEM_ORIGIN,
      },
    );
    const rows = await prisma.account_event.findMany({
      where: { account_id: accountId },
      orderBy: { occurred_at: "asc" },
    });
    expect(rows).toEqual([
      {
        id: expect.any(String),
        ordinal: expect.any(BigInt),
        published_at: null,
        disposition: null,
        seq: null,
        account_id: accountId,
        type: "deal.won",
        deal_id: dealId,
        pipeline_id: "p1",
        contact_id: "c1",
        chat_id: "chat-1",
        campaign_id: "camp-1",
        actor_user_id: null,
        actor_agent_id: "ag-1",
        source: "mcp",
        ai_action_id: "act",
        batch_id: "b",
        batch_event_id: null,
        assignee_user_id: null,
        assignee_agent_id: "ag-1",
        payload: {},
        occurred_at: at(0),
        created_at: expect.any(Date),
      },
      expect.objectContaining({
        type: "contact.deleted",
        deal_id: null,
        contact_id: null,
        assignee_agent_id: null,
        batch_id: null,
      }),
    ]);
    expect(Date.now() - rows[1]!.occurred_at.getTime()).toBeLessThan(60_000);
  });

  it("goes with the change it tells: neither when one of them fails", async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await appendAccountEvents(tx, won());
        throw new Error("interrupted");
      }),
    ).rejects.toThrow("interrupted");
    // Nobody and somebody at once is refused by the database.
    const state = await prisma.$executeRaw`
      INSERT INTO account_event (id, account_id, type, source, payload,
        assignee_user_id, assignee_agent_id, occurred_at)
      VALUES (${randomUUID()}, ${accountId}, 'deal.won', 'system', '{}', 'u', 'a', now())`.then(
      () => null,
      sqlStateOf,
    );
    expect(state).toBe("23514");
    expect(await events.listByDeal(accountId, dealId, 10)).toEqual([]);
  });

  it("writes more events than one statement takes", async () => {
    await append(...Array.from({ length: 2_500 }, () => won()));
    expect(
      await prisma.account_event.count({ where: { account_id: accountId } }),
    ).toBe(2_500);
  });

  it("lists the newest first with who did it, a deleted agent too, only for the account", async () => {
    const user = await prisma.user.create({
      data: {
        memberships: { create: { account_id: accountId, role: "ADMIN" } },
        account_id: accountId,
        name: "Ana",
        email: `${randomUUID()}@db.spec`,
        avatar_ref: "user-12",
      },
    });
    const agent = await prisma.agent.create({
      data: {
        account_id: accountId,
        key: randomUUID(),
        name: "SDR",
        color: 5,
        source: "MCP",
        deleted_at: new Date(),
      },
    });
    await append(
      won({ origin: userOrigin(user.id), occurredAt: at(0) }),
      won({
        type: "deal.lost",
        payload: { reason: "Preço" },
        occurredAt: at(1),
      }),
      won({
        origin: { ...agentOrigin(agent.id), aiActionId: "action-1" },
        occurredAt: at(2),
      }),
      won({ dealId: randomUUID(), occurredAt: at(3) }),
    );

    const lines = (await events.listByDeal(accountId, dealId, 10)).map((line) =>
      line.toJSON(),
    );
    expect(lines).toEqual([
      expect.objectContaining({
        type: "deal.won",
        actor: { type: "agent", id: agent.id, name: "SDR", color: 5 },
        source: "mcp",
        aiActionId: "action-1",
      }),
      {
        id: expect.any(String),
        type: "deal.lost",
        actor: null,
        source: "system",
        aiActionId: null,
        pipelineName: null,
        payload: { reason: "Preço" },
        occurredAt: "2026-12-08T10:01:00.000Z",
      },
      expect.objectContaining({
        actor: {
          type: "user",
          id: user.id,
          name: "Ana",
          avatarRef: "user-12",
        },
        source: "dashboard",
      }),
    ]);
    expect(await events.listByDeal(accountId, dealId, 2)).toHaveLength(2);
    expect(await events.listByDeal(otherAccountId, dealId, 10)).toEqual([]);
  });

  it("the history of a contact has its deals and chats, and what was of the contacts merged into it", async () => {
    const [ana, twin, twinOfTwin, bia, theirs] = [
      await newContact(),
      await newContact(),
      await newContact(),
      await newContact(),
      await newContact(otherAccountId),
    ];
    await prisma.contact.update({
      where: { id: twinOfTwin },
      data: { merged_into_id: twin, deleted_at: new Date() },
    });
    await prisma.contact.update({
      where: { id: twin },
      data: { merged_into_id: ana, deleted_at: new Date() },
    });
    const group = await prisma.pipeline_group.create({
      data: {
        account_id: accountId,
        name: "G",
        color: "gray",
        emoji: "🚀",
        position: 0,
      },
    });
    const pipeline = await prisma.pipeline.create({
      data: {
        account_id: accountId,
        group_id: group.id,
        name: "Inbound",
        position: 0,
      },
    });
    await append(
      won({
        contactId: ana,
        type: "contact.created",
        payload: { source: "MANUAL" },
        dealId: null,
        occurredAt: at(0),
      }),
      won({ contactId: twin, pipelineId: pipeline.id, occurredAt: at(1) }),
      won({
        contactId: twinOfTwin,
        dealId: null,
        type: "chat.started",
        payload: { by: "contact", channel: "WHATSAPP", chatId: "chat-1" },
        occurredAt: at(2),
      }),
      won({ contactId: bia, occurredAt: at(3) }),
      won({ accountId: otherAccountId, contactId: ana, occurredAt: at(4) }),
    );
    const read = async (
      contactId: string,
      types: readonly (typeof ACCOUNT_EVENT_TYPES)[number][] = ACCOUNT_EVENT_TYPES,
      limit = 10,
      channels: readonly DeviceType[] = DEVICE_TYPES,
    ) =>
      (
        await events.listByContact(accountId, contactId, {
          types,
          channels,
          limit,
        })
      ).map((line) => [line.type, line.toJSON().pipelineName]);

    expect(await read(ana)).toEqual([
      ["chat.started", null],
      ["deal.won", "Inbound"],
      ["contact.created", null],
    ]);
    expect(await read(ana, ["deal.won"])).toEqual([["deal.won", "Inbound"]]);
    expect(await read(ana, [])).toEqual([]);
    expect(await read(ana, ACCOUNT_EVENT_TYPES, 1)).toHaveLength(1);
    expect(await read(ana, ACCOUNT_EVENT_TYPES, 10, ["INSTAGRAM"])).toEqual([
      ["deal.won", "Inbound"],
      ["contact.created", null],
    ]);
    expect(await read(theirs)).toEqual([]);
  });

  it("a chat that started on several deals is one line of the contact", async () => {
    const contactId = await newContact();
    const started = (dealId: string, batchId: string, minute: number) =>
      won({
        contactId,
        dealId,
        type: "chat.started",
        payload: { by: "contact", channel: "WHATSAPP", chatId: "chat-1" },
        origin: { ...SYSTEM_ORIGIN, batchId },
        occurredAt: at(minute),
      });
    await append(
      started("d1", "m1", 0),
      started("d2", "m1", 0),
      started("d1", "m2", 1),
    );
    const lines = await events.listByContact(accountId, contactId, {
      types: ACCOUNT_EVENT_TYPES,
      channels: DEVICE_TYPES,
      limit: 10,
    });
    expect(lines).toHaveLength(2);
    expect(await events.listByDeal(accountId, "d2", 10)).toHaveLength(1);
  });
});
