import { recoverPages } from "@shared/util/recovery";
import { createServer } from "node:http";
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
import { PrismaAgentsRepository } from "@modules/ai-actions/infrastructure/repository/prisma-agents.repository";
import { mockAgentQueueJobs } from "@modules/ai-actions/test/mock-agent-works.repository";
import { AgentGatherer } from "@modules/webhooks/application/service/agent-gatherer";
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
    relay = new RelayAccountEventsUseCase(
      feed,
      relays,
      webhooks,
      queue,
      new AgentGatherer(new PrismaAgentsRepository(), relays, mockAppConfig()),
      mockAgentQueueJobs(),
    );
    deliver = new DeliverAccountWebhooksUseCase(
      deliveries,
      webhooks,
      sender,
      cipher,
      mockMailProvider(),
      mockAppConfig({ WEBHOOK_MAX_ATTEMPTS: 3 }),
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

  it("gives up after three attempts; sent again, it keeps its eventId", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    sender.result = {
      ok: false,
      retryable: true,
      statusCode: 500,
      error: "http_error",
    };
    for (let attempt = 1; attempt <= 4; attempt++) {
      await deliver.execute(work);
      await makeDue();
    }
    expect(sender.sent).toHaveLength(3);
    const [dead] = await deliveries.listDeadOfWebhook(work, 50);
    expect(dead?.toJSON()).toMatchObject({ attempts: 3, lastStatusCode: 500 });
    expect((await webhooks.list(accountId))[0]?.toJSON().failed).toBe(1);

    sender.result = { ok: true, statusCode: 200 };
    const other = { ...work, accountId: randomUUID() };
    expect(await deliveries.resendOfWebhook(other)).toBe(0);
    expect(await deliveries.resendOfWebhook(work, dead!.id)).toBe(1);
    await deliver.execute(work);
    expect(new Set(sent().map(({ eventId }) => eventId)).size).toBe(1);
    expect(await deliveries.listDeadOfWebhook(work, 50)).toEqual([]);
  });

  it("sweeps due lines before future retries, even with a small limit", async () => {
    const lines = [await listen(), await listen()].sort((a, b) =>
      a.webhookId.localeCompare(b.webhookId),
    );
    await append();
    await relay.execute(accountId);
    await deliveries.claimNext(lines[0]!, new Date(Date.now() + 60_000));
    const [first] = await deliveries.pendingLines(1, accountId);
    expect(first?.target).toEqual(lines[1]);
    expect(
      (await deliveries.pendingLines(1, accountId, first))[0]?.target,
    ).toEqual(lines[0]);
    expect(
      await deliveries.pendingLines(1, accountId, first, new Date()),
    ).toEqual([]);
  });

  it("rejects a worker resetting a reservation counter within the same cycle", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    const claim = await deliveries.claimNext(
      work,
      new Date(Date.now() + 60000),
    );
    await expect(
      prisma.webhook_delivery.update({
        where: { id: claim!.id },
        data: { attempts: 0 },
      }),
    ).rejects.toThrow(/Invalid reservation counter transition/);
    expect((await rows())[0]).toMatchObject({
      attempts: 1,
      claim_id: claim!.claimId,
    });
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
    const first = (await deliveries.operations(accountId, { view: "events" }))
      .items[0]!;
    expect(first.eventId).toBe(batch.batchId + ":500");
    expect(
      (
        await deliveries.operations(accountId, {
          view: "history",
          eventId: first.eventId,
        })
      ).items,
    ).toMatchObject([{ state: "accepted" }]);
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

  it("another URL gets at once what waited for the old one, without resetting attempts", async () => {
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
    expect(await rows()).toMatchObject([{ status: "DELIVERED", attempts: 2 }]);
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

  it("quarantines incompatible and scalar rows without publishing them or stalling the account", async () => {
    const work = await listen();
    await append("deal.won", SYSTEM_ORIGIN, 3);
    const facts = await prisma.account_event.findMany({
      where: { account_id: accountId },
      orderBy: { ordinal: "asc" },
    });
    await prisma.account_event.update({
      where: { id: facts[0]!.id },
      data: { payload: 42 },
    });
    await prisma.account_event.update({
      where: { id: facts[1]!.id },
      data: { type: "future.v2" },
    });
    await relay.execute(accountId);
    expect(await feed.lastSeq(accountId)).toBe(3);
    expect(
      await prisma.account_event.count({
        where: {
          account_id: accountId,
          disposition: "quarantined",
          published_at: { not: null },
        },
      }),
    ).toBe(2);
    expect(
      await feed.findByIds(
        accountId,
        facts.map((f) => f.id),
      ),
    ).toMatchObject([{ seq: 3 }]);
    await deliver.execute(work);
    expect(sent()).toMatchObject([{ seq: 3 }]);
  });

  it("rolls back cursor and deliveries if a selected event vanished", async () => {
    await listen();
    await append();
    const commit = relays.fanOut.bind(relays);
    const spy = vi
      .spyOn(relays, "fanOut")
      .mockImplementationOnce(async (batch) => {
        await prisma.account_event.deleteMany({
          where: { account_id: accountId },
        });
        return commit(batch);
      });
    try {
      await expect(relay.execute(accountId)).rejects.toThrow();
    } finally {
      spy.mockRestore();
    }
    expect(await feed.lastSeq(accountId)).toBe(0);
    expect(await rows()).toHaveLength(0);
  });

  it("paginates one tenant, even with tied timestamps, and shows the head outside a search", async () => {
    const work = await listen();
    await append("deal.won", SYSTEM_ORIGIN, 31);
    await relay.execute(accountId);
    expect(
      await deliveries.claimNext(
        { ...work, accountId: randomUUID() },
        new Date(Date.now() + 30000),
      ),
    ).toBeNull();
    const pending = await deliveries.operations(accountId, { view: "queue" });
    expect(pending.counts).toMatchObject({
      pending: 31,
      ready: 1,
      blocked: 30,
    });
    expect(pending.hasMore).toBe(true);
    const tail = pending.items.at(-1)!;
    const more = await deliveries.operations(accountId, {
      view: "queue",
      before: tail.at,
      beforeId: tail.id,
    });
    expect(more.hasMore).toBe(false);
    expect(
      new Set([...pending.items, ...more.items].map((i) => i.id)).size,
    ).toBe(31);
    const [first, second] = await rows();
    const filtered = await deliveries.operations(accountId, {
      view: "queue",
      eventId: second!.event_id!,
    });
    expect(filtered.items).toMatchObject([
      { blockedBy: first!.id, state: "blocked" },
    ]);
    await deliver.execute(work);
    const history = await deliveries.operations(accountId, {
      view: "history",
      eventId: first!.event_id!,
    });
    expect(history.items).toMatchObject([
      { state: "accepted", cycle: 1, attempt: 1, deliveryId: first!.id },
    ]);
    expect(history.counts.accepted24h).toBeGreaterThan(0);
    expect(JSON.stringify(history)).not.toMatch(/https:|payload|secret/);
    expect(
      (
        await deliveries.operations(accountId, {
          view: "events",
          eventId: first!.event_id!,
        })
      ).items,
    ).toMatchObject([{ eventType: "deal.won", state: "routed" }]);
    for (const view of ["queue", "events", "history", "works"] as const) {
      const other = await deliveries.operations(randomUUID(), {
        view,
        eventId: first!.event_id!,
      });
      expect(other.items).toEqual([]);
      expect(Object.values(other.counts).every((value) => value === 0)).toBe(
        true,
      );
    }
  });

  it("resolves a shared chat start and hides its receipt on channel revocation", async () => {
    const line = await listen(["chat.started"]);
    const chatId = randomUUID(),
      batchId = randomUUID();
    await prisma.account_feature.deleteMany({
      where: { account_id: accountId, key: "EMAIL_MARKETING" },
    });
    await prisma.$transaction((tx) =>
      appendAccountEvents(tx, [
        {
          accountId,
          chatId,
          type: "chat.started",
          payload: { chatId, channel: "WHATSAPP", by: "contact" },
          origin: { ...SYSTEM_ORIGIN, batchId },
        } as NewAccountEvent,
      ]),
    );
    await relay.execute(accountId);
    expect(
      (
        await deliveries.operations(accountId, {
          view: "queue",
          eventId: batchId,
        })
      ).items,
    ).toHaveLength(1);
    await deliver.execute(line);
    const history = () =>
      deliveries.operations(accountId, { view: "history", eventId: batchId });
    expect((await history()).items).toHaveLength(1);
    await prisma.account_feature.deleteMany({
      where: { account_id: accountId, key: "WHATSAPP_QR" },
    });
    expect((await history()).items).toEqual([]);
  });

  it("hides revoked module events, pending rows, receipts and totals in the same account", async () => {
    const line = await listen();
    await append();
    await relay.execute(accountId);
    await deliver.execute(line);
    await append();
    await relay.execute(accountId);
    expect(
      (await deliveries.operations(accountId, { view: "history" })).counts
        .accepted24h,
    ).toBe(1);
    await prisma.account_feature.deleteMany({
      where: { account_id: accountId, key: "PIPELINE" },
    });
    for (const view of ["events", "queue", "history"] as const) {
      const result = await deliveries.operations(accountId, { view });
      expect(result.items).toEqual([]);
      expect(result.counts).toMatchObject({ accepted24h: 0, pending: 0 });
    }
  });
  it("keeps cancellation and operator evidence after destination removal", async () => {
    const line = await listen();
    await append();
    await relay.execute(accountId);
    const [delivery] = await rows();
    const claim = (await deliveries.claimNext(
      line,
      new Date(Date.now() + 35000),
    ))!;
    expect(await deliveries.canPost(line, claim, 5000)).toBe(true);
    expect(await deliveries.canPost(line, claim, 36000)).toBe(false);
    await webhooks.update(
      accountId,
      line.webhookId,
      { url: "https://changed.example.com/private", sealedSecret: "rotated" },
      "operator",
    );
    expect(await deliveries.canPost(line, claim, 5000)).toBe(false);
    await webhooks.delete(accountId, line.webhookId, "operator");
    const filter = { destinationId: line.webhookId };
    const trace = await deliveries.operations(accountId, {
      view: "history",
      state: "cancelled",
      ...filter,
    });
    expect(trace.items).toMatchObject([
      { deliveryId: delivery!.id, state: "cancelled" },
    ]);
    const changes = await prisma.destination_revision.findMany({
      where: { account_id: accountId },
      orderBy: { id: "asc" },
    });
    expect(changes).toMatchObject([
      { reason: "configured", operator_id: "operator" },
      { reason: "revoked", operator_id: "operator" },
    ]);
    expect(
      changes.some((change) => String(change.hook).includes("private")),
    ).toBe(false);
  });
  it("closes a due batch during a full unrelated page", async () => {
    const batchId = randomUUID();
    await listen();
    await append("deal.won", { ...SYSTEM_ORIGIN, batchId });
    await relay.execute(accountId);
    await prisma.account_event_batch.updateMany({
      where: { account_id: accountId },
      data: { due_at: new Date(0) },
    });
    await append("deal.won", SYSTEM_ORIGIN, 2000);
    await relay.execute(accountId);
    expect(
      await prisma.account_event_batch.count({
        where: { account_id: accountId },
      }),
    ).toBe(0);
    expect(
      await prisma.webhook_delivery.count({
        where: {
          account_webhook: { account_id: accountId },
          event_type: "batch.completed",
        },
      }),
    ).toBe(1);
  }, 30000);
  it("recovers every due subject across accounts and repeated sweep pages", async () => {
    const load = process.env["EVENTS_LOAD_TEST"] === "1";
    const total = load ? 10001 : 21,
      limit = load ? 10000 : 20;
    const second = await prisma.account.create({ data: { name: "control" } });
    const { PgBoss } = await import("pg-boss");
    const name = "recovery-" + randomUUID();
    const pool = new PgBoss({
      connectionString: process.env["API_TEST_DATABASE_URL"]!,
      max: 4,
    });
    const seen = new Set<string>();
    const start = Date.now();
    try {
      await pool.start();
      await pool.createQueue(name, { policy: "stately" });
      for (const [tenant, count] of [
        [accountId, total - 1],
        [second.id, 1],
      ] as const) {
        const agent = await prisma.agent.create({
          data: {
            account_id: tenant,
            key: "load",
            name: "Synthetic",
            color: 1,
            source: "MCP",
          },
        });
        await prisma.webhook_delivery.createMany({
          data: Array.from({ length: count }, (_, i) => ({
            agent_id: agent.id,
            hook: "deal:" + i,
            event_seq: 0,
            event_id: randomUUID(),
            event_type: "agent.work",
            payload: "{}",
            next_attempt_at: new Date(0),
          })),
        });
      }
      const until = new Date();
      const sweep = () =>
        recoverPages<
          Awaited<ReturnType<typeof deliveries.pendingLines>>[number]
        >(
          limit,
          (after) => deliveries.pendingLines(limit, undefined, after, until),
          async ({ target }) => {
            if (
              !("agentId" in target) ||
              ![accountId, second.id].includes(target.accountId)
            )
              return;
            const key = target.agentId + "/" + target.subject;
            const id = await pool.send(name, target, {
              singletonKey: key,
              retryLimit: 2,
            });
            if (id) seen.add(id);
          },
        );
      await sweep();
      expect(seen.size).toBe(total);
      await sweep();
      expect(seen.size).toBe(total);
      if (load)
        process.stdout.write(
          JSON.stringify({
            recovered: seen.size,
            twoSweepsMs: Date.now() - start,
          }) + "\n",
        );
    } finally {
      try {
        await pool.deleteQueue(name);
      } finally {
        await pool.stop({ graceful: true, close: true });
        await prisma.account.delete({ where: { id: second.id } });
      }
    }
  }, 120000);
  it("drains concurrent fan-out exactly once per healthy target and in sequence", async () => {
    // Opt into a multi-page load run locally without adding a long CI delay.
    const load = process.env["EVENTS_LOAD_TEST"] === "1";
    const volume = load ? 3400 : 40;
    const received = new Set<string>();
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => {
        body += String(chunk);
      });
      req.on("end", () => {
        const event = JSON.parse(body) as { eventId: string; seq: number };
        const key = String(req.url) + ":" + event.eventId;
        const duplicate = received.has(key);
        received.add(key);
        // The receiver committed the side effect but the first receipt was lost.
        res
          .writeHead(
            !duplicate && event.seq % 101 === 0
              ? event.seq % 2
                ? 503
                : 429
              : 204,
          )
          .end();
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    try {
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("no receiver");
      sender.send = async (request) => {
        if (!(await request.beforePost?.())) throw new Error("lost claim");
        const response = await fetch(
          "http://127.0.0.1:" + address.port + new URL(request.url).pathname,
          { method: "POST", body: JSON.stringify(request.event) },
        );
        if (!response.ok)
          return {
            ok: false,
            retryable: true,
            error: "http_error",
            statusCode: response.status,
          };
        sender.sent.push(request);
        return { ok: true, statusCode: response.status };
      };
      const lines = [await listen(), await listen(), await listen()];
      const start = Date.now();
      await append("deal.won", SYSTEM_ORIGIN, volume);
      const relayAll = async () => {
        while (await relay.execute(accountId)) {
          /* next page */
        }
      };
      await Promise.all([relayAll(), relayAll()]);
      const published = Date.now();
      expect(await feed.lastSeq(accountId)).toBe(volume);
      const snapshot = await deliveries.operations(accountId, {
        view: "queue",
      });
      expect(snapshot.counts).toMatchObject({
        pending: volume * 3,
        ready: 3,
        blocked: (volume - 1) * 3,
      });
      const read = Date.now();
      const drain = async (line: (typeof lines)[number]) => {
        while (await deliver.execute(line)) {
          await prisma.webhook_delivery.updateMany({
            where: {
              account_webhook_id: line.webhookId,
              status: "PENDING",
              attempts: { gt: 0 },
              claim_id: null,
            },
            data: { next_attempt_at: new Date(0) },
          });
        }
      };
      if (!load) await Promise.all(lines.map(drain));
      else {
        // Exercise two independent worker pools and LISTEN/NOTIFY on a private queue.
        const { PgBoss } = await import("pg-boss");
        const connectionString = process.env["API_TEST_DATABASE_URL"]!;
        const pools = [1, 2].map(
          () => new PgBoss({ connectionString, useListenNotify: true, max: 4 }),
        );
        const name = "load-" + randomUUID();
        const complete = new Set<string>();
        const failures: unknown[] = [];
        try {
          for (const pool of pools) {
            await pool.start();
            await pool.createQueue(name, { policy: "stately", notify: true });
            for (let i = 0; i < 2; i++)
              await pool.work<(typeof lines)[number]>(
                name,
                { batchSize: 1 },
                async (jobs) => {
                  for (const job of jobs) {
                    try {
                      await drain(job.data);
                      complete.add(job.data.webhookId);
                    } catch (error) {
                      failures.push(error);
                      throw error;
                    }
                  }
                },
              );
          }
          for (const line of lines)
            await pools[0]!.send(name, line, {
              singletonKey: line.webhookId,
              retryLimit: 2,
            });
          await vi.waitFor(
            () => expect(complete.size + failures.length).toBe(lines.length),
            { interval: 100, timeout: 240000 },
          );
          expect(failures).toEqual([]);
        } finally {
          await pools[1]!.stop({ graceful: true, close: true });
          try {
            await pools[0]!.deleteQueue(name);
          } finally {
            await pools[0]!.stop({ graceful: true, close: true });
          }
        }
      }
      const end = Date.now();
      for (const line of lines) {
        const events = sender.sent
          .filter((r) => r.url.endsWith(line.webhookId))
          .map((r) => r.event);
        expect(new Set(events.map((e) => e.eventId)).size).toBe(volume);
        expect(events.every((event, i) => event.seq === i + 1)).toBe(true);
      }
      const done = await deliveries.operations(accountId, { view: "history" });
      expect(done.counts).toMatchObject({
        pending: 0,
        accepted24h: volume * 3,
      });
      expect(received.size).toBe(volume * 3);
      expect(
        await prisma.delivery_attempt.count({
          where: { account_id: accountId, outcome: "retry" },
        }),
      ).toBe(3 * Math.floor(volume / 101));
      if (volume > 40)
        process.stdout.write(
          JSON.stringify({
            volume,
            deliveries: volume * 3,
            publishMs: published - start,
            readMs: read - published,
            drainMs: end - read,
          }) + "\n",
        );
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }, 300000);

  it("does not sign a valid JSON envelope that belongs to another event", async () => {
    const line = await listen();
    await append("deal.won", SYSTEM_ORIGIN, 2);
    await relay.execute(accountId);
    const [first, second] = await rows();
    await prisma.webhook_delivery.update({
      where: { id: first!.id },
      data: { payload: second!.payload },
    });
    await deliver.execute(line);
    expect(sent()).toMatchObject([{ seq: 2 }]);
    expect(await rows()).toMatchObject([
      { status: "DEAD", last_error: "unreadable" },
      { status: "DELIVERED" },
    ]);
  });

  it("never posts a fourth time after losing every acknowledgement, even with concurrent recovery", async () => {
    const work = await listen();
    await append("deal.won", SYSTEM_ORIGIN, 2);
    await relay.execute(accountId);
    const start = Date.now();
    const save = vi
      .spyOn(webhooks, "recordDelivered")
      .mockRejectedValue(new Error("lost result"));
    try {
      for (let i = 0; i < 3; i++) {
        vi.setSystemTime(start + i * 120000);
        await expect(deliver.execute(work)).rejects.toThrow("lost result");
      }
      save.mockRestore();
      vi.setSystemTime(start + 360000);
      await Promise.all([deliver.execute(work), deliver.execute(work)]);
      expect(sent().map((e) => e.seq)).toEqual([1, 1, 1, 2]);
      expect(await rows()).toMatchObject([
        { status: "DEAD", attempts: 3, last_error: "outcome_unknown" },
        { status: "DELIVERED", attempts: 1 },
      ]);
      const attempts = await prisma.delivery_attempt.findMany({
        where: { account_id: accountId, event_id: sent()[0]!.eventId },
        orderBy: { attempt: "asc" },
      });
      expect(attempts.map((a) => a.outcome)).toEqual([
        "interrupted",
        "interrupted",
        "interrupted",
      ]);
      expect(attempts[2]?.error).toBe("outcome_unknown");
      expect(await deliveries.resendOfWebhook(work)).toBe(1);
      await deliver.execute(work);
      expect((await rows())[0]).toMatchObject({
        cycle: 2,
        attempts: 1,
        status: "DELIVERED",
      });
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it("commits a 410 and its pause together before another delivery", async () => {
    const work = await listen();
    await append("deal.won", SYSTEM_ORIGIN, 2);
    await relay.execute(accountId);
    sender.result = {
      ok: false,
      statusCode: 410,
      retryable: false,
      error: "http_error",
    };
    await deliver.execute(work);
    expect((await rows()).map((r) => r.status)).toEqual(["DEAD", "PENDING"]);
    expect(
      (await webhooks.findById(accountId, work.webhookId))?.paused?.reason,
    ).toBe("gone");
  });

  it("does not purge a live lease or accept its stale result after completion", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    const claim = (await deliveries.claimNext(
      work,
      new Date(Date.now() + 35000),
    ))!;
    await prisma.webhook_delivery.update({
      where: { id: claim.id },
      data: { created_at: new Date(Date.now() - 8 * 86400000) },
    });
    await deliveries.purge(new Date(Date.now() - 7 * 86400000));
    expect(await webhooks.recordDelivered(work, claim, 200)).toBe(true);
    expect(
      await webhooks.recordDead(work, { gone: true, max: 20 }, claim, {
        error: "http_error",
        statusCode: 410,
      }),
    ).toBe(false);
    expect(
      (await webhooks.findById(accountId, work.webhookId))?.paused,
    ).toBeNull();
  });
});
