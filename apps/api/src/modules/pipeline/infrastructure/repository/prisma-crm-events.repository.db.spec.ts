import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import {
  CrmEvent,
  type CrmEventProps,
} from "@modules/pipeline/domain/entity/crm-event.entity";
import { noTestDatabase } from "@test/database";
import { PrismaCrmEventsRepository } from "./prisma-crm-events.repository";

describe.skipIf(noTestDatabase)("crm events repository (Postgres)", () => {
  const events = new PrismaCrmEventsRepository();
  let accountId: string;
  let otherAccountId: string;
  const dealId = randomUUID();

  const event = (overrides: Partial<CrmEventProps> = {}) =>
    new CrmEvent({
      id: randomUUID(),
      accountId,
      dealId,
      contactId: randomUUID(),
      type: "won",
      origin: { actor: null, source: "system" },
      aiActionId: null,
      payload: {},
      occurredAt: new Date("2026-12-08T10:00:00.000Z"),
      ...overrides,
    });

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

  it("inserts an event once, however often it is asked", async () => {
    const lost = event({ type: "lost", payload: { reason: "Preço" } });
    await events.insert(lost);
    await events.insert(lost);
    const [line, ...rest] = await events.listByDeal(accountId, dealId, 10);
    expect(rest).toEqual([]);
    expect(line?.toJSON()).toEqual({
      id: lost.id,
      type: "lost",
      actor: null,
      source: "system",
      aiActionId: null,
      payload: { reason: "Preço" },
      occurredAt: "2026-12-08T10:00:00.000Z",
    });
    expect(line?.contactId).toBe(lost.contactId);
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
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 8, 10, minute));
    await events.insert(
      event({
        type: "deal_created",
        origin: {
          actor: { type: "user", userId: user.id },
          source: "dashboard",
        },
        payload: {
          pipelineId: "p",
          pipelineName: "Inbound",
          stageId: "s",
          stageName: "Base",
        },
        occurredAt: at(0),
      }),
    );
    await events.insert(
      event({
        type: "assigned",
        origin: { actor: { type: "agent", agentId: agent.id }, source: "mcp" },
        aiActionId: "action-1",
        occurredAt: at(2),
      }),
    );
    // What the trigger `message_chat_started` writes.
    await prisma.$executeRaw`
      INSERT INTO crm_event (id, account_id, deal_id, contact_id, type, source, payload, occurred_at)
      VALUES (${randomUUID()}, ${accountId}, ${dealId}, 'c', 'CHAT_STARTED', 'system',
        '{"by":"contact","channel":"WHATSAPP","chat_id":"chat-1"}'::jsonb, ${at(1)})`;
    await events.insert(event({ dealId: randomUUID(), occurredAt: at(3) }));

    const lines = (await events.listByDeal(accountId, dealId, 10)).map((line) =>
      line.toJSON(),
    );
    expect(
      lines.map(({ type, actor, source }) => [type, actor, source]),
    ).toEqual([
      [
        "assigned",
        { type: "agent", id: agent.id, name: "SDR", color: 5 },
        "mcp",
      ],
      ["chat_started", null, "system"],
      [
        "deal_created",
        { type: "user", id: user.id, name: "Ana", avatarRef: "user-12" },
        "dashboard",
      ],
    ]);
    expect(lines[0]?.aiActionId).toBe("action-1");
    expect(lines[1]?.payload).toEqual({
      by: "contact",
      channel: "WHATSAPP",
      chatId: "chat-1",
    });
    expect(await events.listByDeal(accountId, dealId, 2)).toHaveLength(2);
    expect(await events.listByDeal(otherAccountId, dealId, 10)).toEqual([]);
  });
});
