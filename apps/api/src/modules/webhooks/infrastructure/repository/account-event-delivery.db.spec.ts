import { randomUUID } from "node:crypto";
import { type AccountEventType, sampleAccountEvent } from "@pingo/shared-types";
import { appendAccountEvents } from "@core/database/append-account-event";
import { prisma } from "@core/database/prisma/prisma-client";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import {
  agentOrigin,
  type ChangeOrigin,
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { PrismaAccountEventFeedRepository } from "@modules/activity/infrastructure/repository/prisma-account-event-feed.repository";
import {
  DeliverAccountWebhooksUseCase,
  RelayAccountEventsUseCase,
} from "@modules/webhooks/application/use-case/account-webhooks";
import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import { FakeWebhookSender } from "@modules/webhooks/test/fake-webhook-sender";
import { mockEventDeliveryQueue } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { noTestDatabase } from "@test/database";
import {
  fakeContentCipher,
  mockAppConfig,
  mockLoggerProvider,
  mockMailProvider,
} from "@test/mocks";
import { PrismaAccountEventRelayRepository } from "./prisma-account-event-relay.repository";
import { PrismaAccountWebhooksRepository } from "./prisma-account-webhooks.repository";
import { PrismaWebhookDeliveriesRepository } from "./prisma-webhook-deliveries.repository";

/** From a line of the log to the customer's URL, over the real tables. */
describe.skipIf(noTestDatabase)("an account's events (Postgres)", () => {
  const webhooks = new PrismaAccountWebhooksRepository();
  const deliveries = new PrismaWebhookDeliveriesRepository();
  const relays = new PrismaAccountEventRelayRepository();
  const feed = new PrismaAccountEventFeedRepository();
  const cipher = fakeContentCipher();
  let queue: ReturnType<typeof mockEventDeliveryQueue>;
  let sender: FakeWebhookSender;
  let relay: RelayAccountEventsUseCase;
  let deliver: DeliverAccountWebhooksUseCase;
  let accountId: string;

  const listen = async (
    eventTypes: AccountEventType[] = ["deal.won"],
    pipelineIds: string[] = [],
  ) => {
    const id = randomUUID();
    const sealedSecret = cipher.seal(
      accountWebhookSecretContext(id),
      "whsec_c2VjcmV0",
    );
    await webhooks.create(
      {
        id,
        accountId,
        url: `https://e.com/${id}`,
        sealedSecret,
        eventTypes,
        pipelineIds,
      },
      5,
    );
    return { accountId, webhookId: id };
  };
  const append = (
    type: AccountEventType = "deal.won",
    origin: ChangeOrigin = SYSTEM_ORIGIN,
    copies = 1,
  ) =>
    prisma.$transaction((tx) =>
      appendAccountEvents(
        tx,
        Array.from(
          { length: copies },
          () =>
            ({
              accountId,
              type,
              payload: {},
              dealId: randomUUID(),
              pipelineId: "p1",
              origin,
              occurredAt: new Date(),
            }) as NewAccountEvent,
        ),
      ),
    );
  const sent = () => sender.sent.map(({ event }) => event);
  const rows = () =>
    prisma.webhook_delivery.findMany({
      where: { account_webhook: { account_id: accountId } },
      orderBy: { event_seq: "asc" },
    });
  /** Every waiting retry is due now. */
  const makeDue = () =>
    prisma.webhook_delivery.updateMany({
      where: { account_webhook: { account_id: accountId } },
      data: { next_attempt_at: new Date(0) },
    });

  beforeEach(async () => {
    const account = await prisma.account.create({ data: { name: "db spec" } });
    accountId = account.id;
    queue = mockEventDeliveryQueue();
    sender = new FakeWebhookSender();
    relay = new RelayAccountEventsUseCase(feed, relays, webhooks, queue);
    deliver = new DeliverAccountWebhooksUseCase(
      deliveries,
      webhooks,
      sender,
      cipher,
      mockMailProvider(),
      mockAppConfig({ WEBHOOK_MAX_ATTEMPTS: 8 }),
      mockLoggerProvider(),
    );
  });
  afterEach(() => prisma.account.delete({ where: { id: accountId } }));

  it("the same change reaches the URL once and alike, whoever made it", async () => {
    const work = await listen();
    const agent = await prisma.agent.create({
      data: {
        account_id: accountId,
        key: "sdr",
        name: "SDR",
        color: 1,
        source: "MCP",
      },
    });
    await append("deal.won", userOrigin("u1"));
    await append("deal.won", { actor: null, source: "api" });
    await append("deal.won", agentOrigin(agent.id));
    await relay.execute(accountId);
    await relay.execute(accountId);
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(work);
    expect(await deliver.execute(work)).toBeNull();

    expect(sent()).toMatchObject([
      { type: "deal.won", seq: 1, source: "dashboard" },
      { type: "deal.won", seq: 2, source: "api" },
      { type: "deal.won", seq: 3, source: "mcp", actor: { key: "sdr" } },
    ]);
    const keys = Object.keys(sampleAccountEvent("deal.won")).sort();
    for (const event of sent()) expect(Object.keys(event).sort()).toEqual(keys);
  });

  it("two processes on one account number each event once", async () => {
    await listen();
    await append("deal.won", SYSTEM_ORIGIN, 30);
    await Promise.all([1, 2, 3].map(() => relay.execute(accountId)));
    const numbered = await prisma.account_event.findMany({
      where: { account_id: accountId },
      orderBy: { ordinal: "asc" },
    });
    expect(numbered.map(({ seq }) => seq)).toEqual(
      Array.from({ length: 30 }, (_, index) => index + 1),
    );
    expect(await rows()).toHaveLength(30);
  });

  it("gives up after eight attempts; sent again, it keeps its eventId", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    sender.result = {
      ok: false,
      retryable: true,
      statusCode: 500,
      error: "http_error",
    };
    for (let attempt = 1; attempt <= 9; attempt++) {
      await deliver.execute(work);
      await makeDue();
    }
    expect(sender.sent).toHaveLength(8);
    const [dead] = await deliveries.listDeadOfWebhook(work, 50);
    expect(dead?.toJSON()).toMatchObject({ attempts: 8, lastStatusCode: 500 });
    expect((await webhooks.list(accountId))[0]?.toJSON().failed).toBe(1);

    sender.result = { ok: true, statusCode: 200 };
    const other = { ...work, accountId: randomUUID() };
    expect(await deliveries.resendOfWebhook(other)).toBe(0);
    expect(await deliveries.resendOfWebhook(work, dead!.id)).toBe(1);
    await deliver.execute(work);
    expect(new Set(sent().map(({ eventId }) => eventId)).size).toBe(1);
    expect(await deliveries.listDeadOfWebhook(work, 50)).toEqual([]);
  });

  it("a delivery whose process died goes out again when its lease ends", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    // The process that claimed it never says how it went.
    await deliveries.claimNext(work, new Date(Date.now() + 60_000));
    await deliver.execute(work);
    expect(sender.sent).toHaveLength(0);
    expect(await deliver.execute(work)).toBeInstanceOf(Date);
    await makeDue();
    const [line] = await deliveries.pendingLines(10, accountId);
    expect(line?.target).toEqual(work);
    await deliver.execute(work);
    expect(sender.sent).toHaveLength(1);
  });

  it("500 records changed at once are one delivery", async () => {
    const work = await listen(["deal.won", "contact.created"]);
    const batch = { ...userOrigin("u1"), batchId: randomUUID() };
    await append("deal.won", batch, 500);
    const dueAt = await relay.execute(accountId);
    expect(dueAt).toBeInstanceOf(Date);
    expect(await rows()).toHaveLength(0);

    await prisma.account_event_batch.updateMany({
      where: { account_id: accountId },
      data: { due_at: new Date(0) },
    });
    expect(await relays.pending(10_000)).toContain(accountId);
    expect(await relay.execute(accountId)).toBeNull();
    await deliver.execute(work);
    expect(sent()).toMatchObject([
      {
        type: "batch.completed",
        seq: 500,
        actor: { type: "user", id: "u1" },
        data: { batchId: batch.batchId, counts: { "deal.won": 500 } },
      },
    ]);
    expect(await relays.pending(10_000)).not.toContain(accountId);
  });

  it("counts of a mass operation only what came since each one listens", async () => {
    const early = await listen();
    const batch = { ...userOrigin("u1"), batchId: randomUUID() };
    await append("deal.won", batch, 3);
    await relay.execute(accountId);
    await new Promise((done) => setTimeout(done, 5));
    const late = await listen();
    await append("deal.won", batch, 2);
    await relay.execute(accountId);
    await prisma.account_event_batch.updateMany({
      where: { account_id: accountId },
      data: { due_at: new Date(0) },
    });
    await relay.execute(accountId);
    for (const [work, count] of [
      [early, 5],
      [late, 2],
    ] as const) {
      await deliver.execute(work);
      expect(sent().at(-1)).toMatchObject({
        data: { batchId: batch.batchId, counts: { "deal.won": count } },
      });
    }
  });

  it("what was written before the webhook, or with the module off, never goes out", async () => {
    await append();
    await relay.execute(accountId);
    await listen();
    const off = () =>
      prisma.account_feature.deleteMany({
        where: { account_id: accountId, key: "DEVICE_WEBHOOKS" },
      });
    const on = () =>
      prisma.account_feature.create({
        data: { account_id: accountId, key: "DEVICE_WEBHOOKS" },
      });
    await off();
    await append();
    await relay.execute(accountId);
    await on();
    await relay.execute(accountId);
    expect(await rows()).toHaveLength(0);

    await append();
    await relay.execute(accountId);
    await off();
    expect(await deliveries.pendingLines(10, accountId)).toEqual([]);
    await on();
    expect(await deliveries.pendingLines(10, accountId)).toHaveLength(1);
  });

  it("tells nothing of a module or a channel that is off, one by one or counted", async () => {
    await listen(["deal.won", "chat.assigned"]);
    await prisma.account_feature.deleteMany({
      where: { account_id: accountId, key: { in: ["PIPELINE", "INSTAGRAM"] } },
    });
    const assigned = (channel: "WHATSAPP" | "INSTAGRAM", batchId?: string) =>
      prisma.$transaction((tx) =>
        appendAccountEvents(tx, {
          accountId,
          type: "chat.assigned",
          payload: { to: null, from: null, taken: false, channel, chatId: "c" },
          chatId: "c",
          origin: { ...SYSTEM_ORIGIN, ...(batchId && { batchId }) },
        }),
      );
    await append();
    await assigned("INSTAGRAM");
    await assigned("WHATSAPP");
    const batchId = randomUUID();
    await append("deal.won", { ...SYSTEM_ORIGIN, batchId });
    await assigned("INSTAGRAM", batchId);
    await assigned("WHATSAPP", batchId);
    await relay.execute(accountId);
    await prisma.account_event_batch.updateMany({
      where: { account_id: accountId },
      data: { due_at: new Date(0) },
    });
    await relay.execute(accountId);
    expect((await rows()).map((row) => JSON.parse(row.payload))).toMatchObject([
      { type: "chat.assigned", seq: 3, data: { channel: "WHATSAPP" } },
      { type: "batch.completed", data: { counts: { "chat.assigned": 1 } } },
    ]);
  });

  it("another URL gets at once what waited for the old one, from the first attempt", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    sender.result = {
      ok: false,
      retryable: true,
      statusCode: 500,
      error: "http_error",
    };
    await deliver.execute(work);
    expect(await deliver.execute(work)).toBeInstanceOf(Date);
    expect(sender.sent).toHaveLength(1);

    sender.result = { ok: true, statusCode: 200 };
    await webhooks.update(accountId, work.webhookId, {
      url: "https://new.example.com/hook",
      sealedSecret: cipher.seal(
        accountWebhookSecretContext(work.webhookId),
        "whsec_bmV3",
      ),
    });
    await deliver.execute(work);
    expect(sender.sent.at(-1)).toMatchObject({
      url: "https://new.example.com/hook",
      secret: "whsec_bmV3",
    });
    expect(await rows()).toMatchObject([{ status: "DELIVERED", attempts: 1 }]);
  });

  it("a paused one keeps what it was owed, and gets nothing new", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    await webhooks.update(accountId, work.webhookId, { paused: true });
    await append();
    await relay.execute(accountId);
    expect(await deliver.execute(work)).toBeNull();
    expect(sender.sent).toEqual([]);
    await webhooks.update(accountId, work.webhookId, { paused: false });
    await deliver.execute(work);
    expect(sent()).toMatchObject([{ seq: 1 }]);
  });

  it("an agent is owed each body once, on the line of its subject", async () => {
    const agent = await prisma.agent.create({
      data: {
        account_id: accountId,
        key: "sdr",
        name: "SDR",
        color: 1,
        source: "MCP",
      },
    });
    const line = (subject: string) => ({
      accountId,
      agentId: agent.id,
      subject,
    });
    const add = (subject: string, eventId: string) =>
      deliveries.addForAgent({
        work: line(subject),
        event: { eventId, type: "action.decided" },
        eventType: "action.decided",
      });
    await add("action:1", "1:decided");
    await add("action:1", "1:decided");
    await add("action:2", "2:decided");
    expect(
      (await deliveries.pendingLines(10, accountId)).map((l) => l.target),
    ).toEqual([line("action:1"), line("action:2")]);

    const lease = new Date(Date.now() + 60_000);
    const first = await deliveries.claimNext(line("action:1"), lease);
    expect(first?.event).toMatchObject({ eventId: "1:decided" });
    await deliveries.markDelivered(first!.id, 200);
    expect(await deliveries.nextAttemptAt(line("action:1"))).toBeNull();
    expect(await deliveries.nextAttemptAt(line("action:2"))).not.toBeNull();

    // Not without a module an agent needs.
    await prisma.account_feature.deleteMany({
      where: { account_id: accountId, key: "MCP" },
    });
    expect(await deliveries.pendingLines(10, accountId)).toEqual([]);
    expect(await deliveries.claimNext(line("action:2"), lease)).toBeNull();
  });
});
