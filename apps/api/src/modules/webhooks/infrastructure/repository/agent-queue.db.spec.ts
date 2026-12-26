import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import {
  AGENT_EVENT_TYPES,
  type AgentWorkMessage,
  MAX_WORK_EVENTS,
  type PlatformFeature,
} from "@pingo/shared-types";
import { appendAccountEvents } from "@core/database/append-account-event";
import { prisma } from "@core/database/prisma/prisma-client";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import {
  agentOrigin,
  type ChangeOrigin,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { PrismaAccountEventFeedRepository } from "@modules/activity/infrastructure/repository/prisma-account-event-feed.repository";
import { AgentQueueNotifier } from "@modules/ai-actions/application/service/agent-queue-notifier";
import { AgentQueuePlanner } from "@modules/ai-actions/application/service/agent-queue-planner";
import { AgentWorkMessages } from "@modules/ai-actions/application/service/agent-work-messages";
import { QueueActionWebhookUseCase } from "@modules/ai-actions/application/use-case/actions";
import {
  DispatchAgentWorksUseCase,
  ReadAgentWorkUseCase,
  FinishAgentWorkUseCase,
  SettleAgentWorkUseCase,
  SweepAgentWorksUseCase,
  TakeNextWorkUseCase,
} from "@modules/ai-actions/application/use-case/works";
import {
  type Agent,
  agentWebhookSecretContext,
} from "@modules/ai-actions/domain/entity/agent.entity";
import { PrismaAgentWorksRepository } from "@modules/ai-actions/infrastructure/repository/prisma-agent-works.repository";
import { PrismaAgentsRepository } from "@modules/ai-actions/infrastructure/repository/prisma-agents.repository";
import { PrismaAiActionsRepository } from "@modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository";
import { mockAgentQueueJobs } from "@modules/ai-actions/test/mock-agent-works.repository";
import { AgentGatherer } from "@modules/webhooks/application/service/agent-gatherer";
import { RelayAccountEventsUseCase } from "@modules/webhooks/application/use-case/account-webhooks";
import { DeliverAgentWebhooksUseCase } from "@modules/webhooks/application/use-case/agent-webhooks";
import { DeliveryAgentWorkLine } from "@modules/webhooks/infrastructure/provider/delivery-agent-work.line";
import { FakeWebhookSender } from "@modules/webhooks/test/fake-webhook-sender";
import { mockEventDeliveryQueue } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { addWhatsAppChat } from "@test/chats";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import {
  fakeContentCipher,
  mockAppConfig,
  mockLoggerProvider,
  mockMailProvider,
} from "@test/mocks";
import { PrismaAccountEventRelayRepository } from "./prisma-account-event-relay.repository";
import { PrismaAccountWebhooksRepository } from "./prisma-account-webhooks.repository";
import { PrismaWebhookDeliveriesRepository } from "./prisma-webhook-deliveries.repository";

const everything = Object.fromEntries(
  AGENT_EVENT_TYPES.map((type) => [type, true]),
);

/** From a line of the log to the agent, over the real tables. */
describe.skipIf(noTestDatabase)("the queue of an agent (Postgres)", () => {
  const agents = new PrismaAgentsRepository();
  const works = new PrismaAgentWorksRepository();
  const actions = new PrismaAiActionsRepository();
  const relays = new PrismaAccountEventRelayRepository();
  const deliveries = new PrismaWebhookDeliveriesRepository();
  const feed = new PrismaAccountEventFeedRepository();
  const cipher = fakeContentCipher();
  const config = mockAppConfig({
    WEBHOOK_MAX_ATTEMPTS: 3,
    AGENT_QUEUE_PARALLEL: 5,
    AGENT_QUEUE_BRAKE_PER_HOUR: 3,
  });

  let device: SeededDevice;
  let accountId: string;
  let sender: FakeWebhookSender;
  let mail: ReturnType<typeof mockMailProvider>;
  let relay: RelayAccountEventsUseCase;
  let dispatch: DispatchAgentWorksUseCase;
  let deliver: DeliverAgentWebhooksUseCase;
  let next: TakeNextWorkUseCase;
  let finish: FinishAgentWorkUseCase;
  let sweep: SweepAgentWorksUseCase;
  let answer: QueueActionWebhookUseCase;

  beforeEach(async () => {
    device = await seedDevice();
    accountId = device.accountId;
    sender = new FakeWebhookSender();
    mail = mockMailProvider();
    const logger = mockLoggerProvider();
    const jobs = mockAgentQueueJobs();
    const lines = mockEventDeliveryQueue();
    const notifier = new AgentQueueNotifier(agents, mail, config, logger);
    const planner = new AgentQueuePlanner(works, config);
    const settle = new SettleAgentWorkUseCase(agents, works, jobs, notifier);
    const messages = new AgentWorkMessages(works, feed, actions);
    relay = new RelayAccountEventsUseCase(
      feed,
      relays,
      new PrismaAccountWebhooksRepository(),
      lines,
      new AgentGatherer(agents, relays, config),
      jobs,
    );
    dispatch = new DispatchAgentWorksUseCase(
      agents,
      works,
      new DeliveryAgentWorkLine(lines),
      planner,
      messages,
    );
    deliver = new DeliverAgentWebhooksUseCase(
      deliveries,
      agents,
      actions,
      settle,
      sender,
      cipher,
      config,
      logger,
    );
    next = new TakeNextWorkUseCase(works, planner, messages);
    finish = new FinishAgentWorkUseCase(works, jobs);
    sweep = new SweepAgentWorksUseCase(works, jobs, settle, notifier);
    answer = new QueueActionWebhookUseCase(actions, agents, works, jobs);
  });
  afterEach(() => device.remove());

  const addAgent = async (
    key: string,
    { url = true, confirmsDone = false } = {},
  ): Promise<Agent> => {
    const agent = await agents.create({
      accountId,
      key,
      name: key,
      color: 1,
      active: true,
      source: "dashboard",
      policy: {},
      responseWebhookUrl: url ? `https://${key}.example.com/hook` : null,
      hears: everything,
      confirmsDone,
    });
    await agents.update(accountId, agent.id, {
      responseWebhookSecret: cipher.seal(
        agentWebhookSecretContext(agent.id),
        "s3cret",
      ),
    });
    return agent;
  };
  const ref = (agent: Agent) => ({
    type: "agent" as const,
    id: agent.id,
    key: agent.key,
    name: agent.name,
    color: 1,
  });
  const change = (
    dealId: string,
    assignee: Agent | null,
    {
      type = "deal.updated",
      origin = userOrigin("u1"),
      batchId,
      payload = { fields: ["value"] },
    }: {
      type?: "deal.updated" | "deal.assigned" | "deal.won";
      origin?: ChangeOrigin;
      batchId?: string;
      payload?: object;
    } = {},
  ) =>
    ({
      accountId,
      type,
      payload,
      dealId,
      pipelineId: "p1",
      origin: { ...origin, ...(batchId && { batchId }) },
      occurredAt: new Date(),
      assignee: assignee && { type: "agent", agentId: assignee.id },
    }) as NewAccountEvent;
  const happen = async (...events: NewAccountEvent[]) => {
    await prisma.$transaction((tx) => appendAccountEvents(tx, events));
    await relay.execute(accountId);
  };
  const rows = (agent: Agent) =>
    prisma.agent_work.findMany({
      where: { agent_id: agent.id },
      orderBy: { created_at: "asc" },
    });
  const makeDue = () =>
    prisma.agent_work.updateMany({
      where: {
        account_id: accountId,
        status: { in: ["gathering", "held", "queued"] },
      },
      data: { due_at: new Date(Date.now() - 1000) },
    });
  /** What is due goes to the URL of the agent. */
  const goOut = async (agent: Agent) => {
    await makeDue();
    await dispatch.execute({ accountId, agentId: agent.id });
    for (const { target } of await deliveries.pendingLines(100, accountId)) {
      if ("agentId" in target) await deliver.execute(target);
    }
  };
  const sentTo = (agent: Agent) =>
    sender.sent
      .filter(({ url }) => url === `https://${agent.key}.example.com/hook`)
      .map(({ event }) => event as unknown as AgentWorkMessage);

  it("a deal passed on wakes who got it and who lost it", async () => {
    const [a, b] = [await addAgent("a"), await addAgent("b")];
    const dealId = randomUUID();
    await happen(
      change(dealId, b, {
        type: "deal.assigned",
        payload: { to: ref(b), from: ref(a), taken: false },
      }),
    );
    for (const agent of [a, b]) {
      const [work] = await rows(agent);
      expect(work!.due_at.getTime()).toBeLessThan(Date.now() + 5000);
      await goOut(agent);
      expect(sentTo(agent)).toMatchObject([
        {
          eventId: work!.id,
          type: "agent.work",
          data: {
            workId: work!.id,
            agentId: agent.id,
            subject: { type: "deal", id: dealId },
            events: [
              {
                type: "deal.assigned",
                seq: 1,
                data: { dealId, from: { id: a.id }, to: { id: b.id } },
              },
            ],
            moreEvents: 0,
          },
        },
      ]);
      expect(await rows(agent)).toMatchObject([
        { status: "done", attempts: 1, via: "webhook" },
      ]);
    }
  });

  it("gathers what happens to a deal, never past the moment the first one set", async () => {
    const agent = await addAgent("a");
    const dealId = randomUUID();
    await happen(change(dealId, agent));
    const [first] = await rows(agent);
    await happen(change(dealId, agent));
    await happen(change(dealId, agent, { type: "deal.won", payload: {} }));
    const [work, ...others] = await rows(agent);
    expect(others).toEqual([]);
    expect(work).toMatchObject({
      id: first!.id,
      event_count: 3,
      gather_until: first!.gather_until,
    });
    expect(work!.due_at.getTime()).toBeGreaterThanOrEqual(
      first!.due_at.getTime(),
    );
    const soon = new Date(Date.now() + 1000);
    await prisma.agent_work.updateMany({
      where: { id: work!.id },
      data: { gather_until: soon },
    });
    await happen(change(dealId, agent));
    expect((await rows(agent))[0]!.due_at).toEqual(soon);

    await goOut(agent);
    expect(
      sentTo(agent).map(({ data }) => data.events.map((e) => e.seq)),
    ).toEqual([[1, 2, 3, 4]]);
  });

  it("does not wake an agent with what it did itself", async () => {
    const agent = await addAgent("a");
    await happen(
      change(randomUUID(), agent, { origin: agentOrigin(agent.id) }),
    );
    expect(await rows(agent)).toEqual([]);
  });

  it("what happens while a work is out goes in the next one, never beside it", async () => {
    const agent = await addAgent("a", { confirmsDone: true });
    const dealId = randomUUID();
    await happen(change(dealId, agent));
    await goOut(agent);
    await happen(change(dealId, agent, { type: "deal.won", payload: {} }));
    await happen(change(randomUUID(), agent));
    await goOut(agent);
    // The other deal does not wait for this one.
    expect(sentTo(agent)).toHaveLength(2);
    const [out, waits] = await rows(agent);
    expect(out!.status).toBe("delivered");
    expect(waits).toMatchObject({ subject_id: dealId, status: "gathering" });

    await finish.execute({
      accountId,
      agentId: agent.id,
      workId: out!.id,
      summary: "Feito",
    });
    await goOut(agent);
    expect(sentTo(agent).at(-1)).toMatchObject({
      eventId: waits!.id,
      data: { events: [{ type: "deal.won" }] },
    });
  });

  it("numbers every deal copy but wakes the agent once across relay pages", async () => {
    const agent = await addAgent("pages");
    const batchId = randomUUID();
    const chatId = randomUUID();
    const contactId = randomUUID();
    await happen(
      ...Array.from(
        { length: 201 },
        () =>
          ({
            ...change(randomUUID(), agent, { batchId }),
            type: "chat.started",
            contactId,
            chatId,
            payload: { chatId, channel: "WHATSAPP", by: "contact" },
          }) as NewAccountEvent,
      ),
    );
    expect(
      await prisma.account_event.count({
        where: { account_id: accountId, batch_id: batchId, seq: { not: null } },
      }),
    ).toBe(201);
    expect(await rows(agent)).toMatchObject([
      { event_count: 1, subject_id: chatId },
    ]);
  });

  it("a hundred deals at once are one work, with the batch to read them by", async () => {
    const agent = await addAgent("a");
    const batchId = randomUUID();
    await happen(
      ...Array.from({ length: 100 }, () =>
        change(randomUUID(), agent, {
          type: "deal.assigned",
          batchId,
          payload: { to: ref(agent), from: null, taken: false },
        }),
      ),
    );
    await goOut(agent);
    const [message, ...others] = sentTo(agent);
    expect(others).toEqual([]);
    expect(message!.data).toMatchObject({
      subject: { type: "batch", id: batchId },
      moreEvents: 100 - MAX_WORK_EVENTS,
    });
    expect(message!.data.events).toHaveLength(MAX_WORK_EVENTS);
    const reader = new ReadAgentWorkUseCase(works, feed);
    const input = {
      accountId,
      agentId: agent.id,
      workId: message!.data.workId,
      after: 0,
      limit: 50,
    };
    const first = await reader.events(input);
    expect(first.events).toEqual(message!.data.events);
    const last = await reader.events({ ...input, after: first.nextAfter! });
    expect(last.nextAfter).toBeNull();
    expect(last.incomplete).toBe(false);
    expect(
      new Set([...first.events, ...last.events].map((e) => e.eventId)).size,
    ).toBe(100);
    expect(
      await reader.events({ ...input, modules: ["CONTACTS"] }),
    ).toMatchObject({ events: [], nextAfter: null });
    await expect(
      reader.events({ ...input, agentId: randomUUID() }),
    ).rejects.toThrow();
    await expect(
      reader.events({ ...input, accountId: randomUUID() }),
    ).rejects.toThrow();
    await expect(
      reader.attempts({ ...input, agentId: randomUUID() }),
    ).rejects.toThrow();
    expect((await reader.attempts(input)).items).toMatchObject([
      { via: "webhook", outcome: "accepted" },
    ]);
    await prisma.account_event.delete({
      where: { id: first.events[0]!.eventId },
    });
    expect((await reader.events(input)).incomplete).toBe(true);
  });

  it("two agents that wake each other stop at the brake, and the ADMIN is told", async () => {
    await prisma.user.create({
      data: {
        account_id: accountId,
        memberships: { create: { account_id: accountId, role: "ADMIN" } },
        name: "Bia",
        email: `${randomUUID()}@db.spec`,
      },
    });
    const agent = await addAgent("a");
    const dealId = randomUUID();
    for (let round = 0; round < 5; round++) {
      await happen(change(dealId, agent));
      await goOut(agent);
    }
    expect(sentTo(agent)).toHaveLength(3);
    const held = (await rows(agent)).at(-1)!;
    // What goes on happening is kept in the one that waits.
    expect(held).toMatchObject({
      status: "held",
      error: "loop",
      event_count: 2,
    });
    expect(held.due_at.getTime()).toBeGreaterThan(Date.now() + 50 * 60_000);
    await sweep.execute();
    await sweep.execute();
    expect(mail.send).toHaveBeenCalledTimes(1);
    // Another deal goes on as always.
    await happen(change(randomUUID(), agent));
    await goOut(agent);
    expect(sentTo(agent)).toHaveLength(4);
  });

  it("a person who writes is heard in a chat the brake stopped", async () => {
    const { id: chatId } = await addWhatsAppChat(device, "1@lid");
    const agent = await addAgent("a");
    const inChat = (type: "chat.assigned" | "chat.message_received") =>
      ({
        accountId,
        type,
        chatId,
        payload: {
          chatId,
          channel: "WHATSAPP",
          deviceId: device.deviceId,
          ...(type === "chat.assigned"
            ? { to: null, from: null, taken: false }
            : {
                messageId: "m",
                messageType: "text",
                by: "contact",
                isGroup: false,
              }),
        },
        origin: userOrigin("u1"),
        occurredAt: new Date(),
        assignee: { type: "agent", agentId: agent.id },
      }) as NewAccountEvent;
    for (let round = 0; round < 4; round++) {
      await happen(inChat("chat.assigned"));
      await goOut(agent);
    }
    expect(sentTo(agent)).toHaveLength(3);
    expect((await rows(agent)).at(-1)).toMatchObject({ status: "held" });
    // Something else in the chat goes on waiting.
    await happen(inChat("chat.assigned"));
    expect((await rows(agent)).at(-1)).toMatchObject({ status: "held" });

    await happen(inChat("chat.message_received"));
    const work = (await rows(agent)).at(-1)!;
    expect(work).toMatchObject({
      status: "gathering",
      error: null,
      event_count: 3,
      event_types: ["chat.assigned", "chat.message_received"],
    });
    expect(work.due_at.getTime()).toBeLessThan(Date.now() + 60_000);
    // And for as long as they write.
    for (let round = 0; round < 5; round++) {
      await goOut(agent);
      await happen(inChat("chat.message_received"));
    }
    expect(sentTo(agent)).toHaveLength(8);
  });

  it("what somebody wrote while it was being held is not held with it", async () => {
    const agent = await addAgent("a");
    const queue = { accountId, agentId: agent.id };
    const dealId = randomUUID();
    await happen(change(dealId, agent));
    await makeDue();
    const state = await works.state(queue, new Date(), ["PIPELINE"]);
    const read = state!.due[0]!;
    await happen(change(dealId, agent));
    const until = new Date(Date.now() + 3_600_000);
    await works.hold(queue, [{ work: read, until }]);
    expect(await rows(agent)).toMatchObject([
      { status: "gathering", event_count: 2 },
    ]);
    await works.hold(queue, [{ work: { ...read, eventCount: 2 }, until }]);
    expect(await rows(agent)).toMatchObject([
      { status: "held", due_at: until, error: "loop" },
    ]);
  });

  describe("an agent with no URL", () => {
    it("takes the same content, one at a time, and says when it is done", async () => {
      const agent = await addAgent("a", { url: false });
      const dealId = randomUUID();
      await happen(change(dealId, agent), change(dealId, agent));
      expect(await next.execute(agent)).toMatchObject({
        work: null,
        isPaused: false,
        nextAt: (await rows(agent))[0]!.due_at,
      });
      await makeDue();
      const [one, two] = await Promise.all([
        next.execute(agent),
        next.execute(agent),
      ]);
      const taken = [one, two].filter(({ work }) => work !== null);
      expect(taken).toMatchObject([
        {
          work: {
            type: "agent.work",
            data: { subject: { id: dealId }, moreEvents: 0 },
          },
        },
      ]);
      const { workId } = (taken[0]!.work as AgentWorkMessage).data;
      const done = { accountId, agentId: agent.id, workId };
      await finish.execute({ ...done, summary: "Feito" });
      await finish.execute({ ...done, summary: "De novo" });
      expect(await rows(agent)).toMatchObject([
        { status: "done", via: "pull", summary: "Feito" },
      ]);
    });

    it("has it back when it does not finish, and at last it is given up", async () => {
      const agent = await addAgent("a", { url: false });
      await happen(change(randomUUID(), agent));
      await makeDue();
      const ids = new Set<string>();
      for (let take = 0; take < 3; take++) {
        const { work } = await next.execute(agent);
        ids.add(work!.eventId);
        await prisma.agent_work.updateMany({
          where: { agent_id: agent.id },
          data: { expires_at: new Date(Date.now() - 1000) },
        });
      }
      expect(ids.size).toBe(1);
      expect(await next.execute(agent)).toMatchObject({ work: null });
      expect(await rows(agent)).toMatchObject([
        { status: "failed", error: "never_finished", attempts: 3 },
      ]);
    });
  });

  it("one that finishes late still finishes, and does not have it again", async () => {
    const agent = await addAgent("a", { url: false });
    await happen(change(randomUUID(), agent));
    await makeDue();
    const { work } = await next.execute(agent);
    await prisma.agent_work.updateMany({
      where: { agent_id: agent.id },
      data: { expires_at: new Date(Date.now() - 1000) },
    });
    await sweep.execute();
    expect(await rows(agent)).toMatchObject([{ status: "queued" }]);
    await finish.execute({
      accountId,
      agentId: agent.id,
      workId: work!.eventId,
      summary: "Feito",
    });
    expect(await next.execute(agent)).toMatchObject({ work: null });
    expect(await rows(agent)).toMatchObject([
      { status: "done", summary: "Feito" },
    ]);
  });

  it("shares one budget when delivery switches from pull to push", async () => {
    const agent = await addAgent("mixed");
    const queue = { accountId, agentId: agent.id };
    const dealId = randomUUID();
    await happen(change(dealId, agent));
    await makeDue();
    for (let i = 1; i <= 2; i++) {
      expect((await next.execute(agent)).work).toBeTruthy();
      await prisma.agent_work.updateMany({
        where: { agent_id: agent.id },
        data: { expires_at: new Date(0) },
      });
      await works.expire(new Date(), queue);
    }
    await dispatch.execute(queue);
    const line = { ...queue, subject: `deal:${dealId}` };
    const last = await deliveries.claimNext(line, new Date(Date.now() - 100));
    expect(last?.attempts).toBe(3);
    expect(
      (await deliveries.operations(accountId, { view: "works" })).items,
    ).toMatchObject([{ state: "sending", destinationId: agent.id }]);
    await deliver.execute(line);
    expect(sender.sent).toHaveLength(0);
    expect(await rows(agent)).toMatchObject([
      { status: "failed", attempts: 3 },
    ]);
  });

  it("shows the pending retry and accepts only the new claim after URL rotation", async () => {
    const agent = await addAgent("a");
    const queue = { accountId, agentId: agent.id };
    const dealId = randomUUID();
    await happen(change(dealId, agent));
    await makeDue();
    await dispatch.execute(queue);
    const line = { ...queue, subject: `deal:${dealId}` };
    const first = (await deliveries.claimNext(
      line,
      new Date(Date.now() + 35000),
    ))!;
    const retryAt = new Date(Date.now() + 10000);
    expect(
      await deliveries.markFailed(first, {
        error: "http_error",
        statusCode: 503,
        retryAt,
      }),
    ).toBe(true);
    const list = async () =>
      (await works.list(queue, { limit: 10 })).items[0]!.toJSON();
    expect(await list()).toMatchObject({
      status: "queued",
      attempts: 1,
      dueAt: retryAt.toISOString(),
      error: "http_error",
      canResend: false,
    });
    await agents.update(accountId, agent.id, {
      responseWebhookUrl: "https://new.example.com/hook",
      responseWebhookSecret: cipher.seal(
        agentWebhookSecretContext(agent.id),
        "new",
      ),
    });
    expect(await list()).toMatchObject({ attempts: 1, error: null });
    const current = (await deliveries.claimNext(
      line,
      new Date(Date.now() + 60000),
    ))!;
    expect(current.attempts).toBe(first.attempts + 1);
    expect(await deliveries.markDelivered(first, 200)).toBe(false);
    expect(await deliveries.markDelivered(current, 202)).toBe(true);
    const reader = new ReadAgentWorkUseCase(works, feed);
    const input = { ...queue, workId: (await list()).id, limit: 1 };
    const firstPage = await reader.attempts(input);
    expect(firstPage.items).toMatchObject([
      { attempt: 2, outcome: "accepted", httpCode: 202 },
    ]);
    expect(
      (await reader.attempts({ ...input, cursor: firstPage.nextCursor! }))
        .items,
    ).toMatchObject([{ attempt: 1, outcome: "retry", httpCode: 503 }]);
  });

  it("retries a lost receipt against a loopback inbox without duplicating its effect", async () => {
    const agent = await addAgent("loopback", { confirmsDone: true });
    const queue = { accountId, agentId: agent.id };
    const dealId = randomUUID();
    await happen(change(dealId, agent));
    await makeDue();
    await dispatch.execute(queue);
    const target = { ...queue, subject: `deal:${dealId}` };
    const seen: string[] = [];
    const inbox = new Set<string>();
    const server = createServer(async (req, res) => {
      let body = "";
      for await (const part of req) body += String(part);
      const { eventId } = JSON.parse(body) as { eventId: string };
      seen.push(eventId);
      inbox.add(eventId);
      // The consumer committed its effect before the first connection dropped.
      if (seen.length === 1) res.destroy();
      else res.writeHead(202).end();
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    try {
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("Missing local port");
      const post = (body: object) =>
        fetch(`http://127.0.0.1:${address.port}/inbox`, {
          method: "POST",
          body: JSON.stringify(body),
        });
      // Inject only the test transport. Production destinations always require HTTPS.
      vi.spyOn(sender, "send").mockImplementation(async ({ event }) => {
        const response = await post(event);
        return { ok: true, statusCode: response.status };
      });
      const lost = await deliveries.claimNext(target, new Date(Date.now() - 1));
      await expect(post(lost!.event!)).rejects.toThrow();
      await deliver.execute(target);
      const [work] = await rows(agent);
      expect(seen).toEqual([work!.id, work!.id]);
      expect(inbox.size).toBe(1);
      expect(work).toMatchObject({
        status: "delivered",
        attempts: 2,
        confirmed_at: null,
      });
      await Promise.all(
        [1, 2].map(() =>
          finish.execute({ ...queue, workId: work!.id, summary: "ok" }),
        ),
      );
      expect((await rows(agent))[0]).toMatchObject({
        status: "done",
        confirmed_at: expect.any(Date),
      });
      expect(await deliveries.markDelivered(lost!, 200)).toBe(false);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("a pending payload ages out with a visible failure and can be rebuilt by an admin", async () => {
    const agent = await addAgent("expired");
    const queue = { accountId, agentId: agent.id };
    await happen(change(randomUUID(), agent));
    await makeDue();
    await dispatch.execute(queue);
    const past = new Date(Date.now() - 8 * 86400000);
    const where = { agent_id: agent.id };
    await prisma.agent_work.updateMany({ where, data: { sent_at: past } });
    await prisma.webhook_delivery.updateMany({
      where,
      data: { created_at: past },
    });
    await deliveries.purge(new Date(Date.now() - 7 * 86400000));
    await sweep.execute();
    const [work] = await rows(agent);
    expect(work).toMatchObject({ status: "failed", error: "expired" });
    expect(await prisma.webhook_delivery.count({ where })).toBe(0);
    expect(await works.resend(queue, work!.id)).toBe(true);
    await goOut(agent);
    expect(sentTo(agent)[0]?.eventId).toBe(work!.id);
    const trail = await new ReadAgentWorkUseCase(works, feed).attempts({
      ...queue,
      workId: work!.id,
      limit: 10,
    });
    expect(trail.items.map((x) => x.outcome)).toEqual(["accepted", "expired"]);
  });

  it("a delivery that ended and was not settled does not hold its subject", async () => {
    const agent = await addAgent("a");
    const queue = { accountId, agentId: agent.id };
    const line = { agent_id: agent.id };
    const [accepted, refused, lost, going] = [1, 2, 3, 4].map(() =>
      randomUUID(),
    );
    const subjects = [accepted!, refused!, lost!, going!];
    await happen(...subjects.map((dealId) => change(dealId, agent)));
    await makeDue();
    await dispatch.execute(queue);
    const works = await rows(agent);
    expect(works.map(({ status }) => status)).toEqual(
      subjects.map(() => "sending"),
    );
    const workOf = (dealId: string) =>
      works.find(({ subject_id }) => subject_id === dealId)!.id;
    // The process that sent them died before it said so.
    const ended = (dealId: string, data: object) =>
      prisma.webhook_delivery.updateMany({
        where: { ...line, event_id: workOf(dealId) },
        data,
      });
    await ended(accepted!, { status: "DELIVERED", attempts: 1 });
    await ended(refused!, { status: "DEAD", last_error: "timeout" });
    await prisma.webhook_delivery.deleteMany({
      where: { ...line, event_id: workOf(lost!) },
    });
    await sweep.execute();
    // It may be settling them right now.
    expect(new Set((await rows(agent)).map(({ status }) => status))).toEqual(
      new Set(["sending"]),
    );

    const past = new Date(Date.now() - 2 * 60_000);
    await prisma.agent_work.updateMany({
      where: line,
      data: { sent_at: past },
    });
    await prisma.$executeRaw`
      UPDATE webhook_delivery SET updated_at = ${past} WHERE agent_id = ${agent.id}`;
    await sweep.execute();
    const now = await rows(agent);
    const stateOf = (dealId: string) =>
      now.find(({ subject_id }) => subject_id === dealId)!;
    expect(stateOf(accepted!)).toMatchObject({ status: "done", attempts: 1 });
    expect(stateOf(refused!)).toMatchObject({
      status: "failed",
      error: "timeout",
    });
    expect(stateOf(lost!)).toMatchObject({ status: "queued" });
    expect(stateOf(going!)).toMatchObject({ status: "sending" });
  });

  it("says at the top of the body what happened, and to what", async () => {
    const agent = await addAgent("a");
    const dealId = randomUUID();
    await happen(
      change(dealId, agent),
      change(dealId, agent, { type: "deal.won", payload: {} }),
      change(dealId, agent),
    );
    await goOut(agent);
    expect(sentTo(agent)).toMatchObject([
      {
        type: "agent.work",
        data: {
          agentId: agent.id,
          eventTypes: ["deal.updated", "deal.won"],
          dealId,
          pipelineId: "p1",
          contactId: null,
          chatId: null,
          events: [
            { type: "deal.updated" },
            { type: "deal.won" },
            { type: "deal.updated" },
          ],
        },
      },
    ]);
  });

  it("gives a connection only what its modules read, and keeps the rest", async () => {
    const agent = await addAgent("a", { url: false });
    const dealId = randomUUID();
    await happen(change(dealId, agent));
    await makeDue();
    expect(
      await next.execute(agent, ["MCP", "AI_ACTIONS", "CONTACTS"]),
    ).toMatchObject({ work: null, isPaused: false });
    expect(await rows(agent)).toMatchObject([{ status: "gathering" }]);
    expect(
      await next.execute(agent, ["MCP", "AI_ACTIONS", "PIPELINE"]),
    ).toMatchObject({ work: { data: { dealId } } });
  });

  it("says of a work only the types that who asks may read", async () => {
    const agent = await addAgent("a");
    await happen(change(randomUUID(), agent));
    const [row] = await rows(agent);
    await prisma.agent_work.update({
      where: { id: row!.id },
      data: { event_types: [...row!.event_types, "chat.deleted"] },
    });
    const typesFor = async (...modules: PlatformFeature[]) => {
      const queue = { accountId, agentId: agent.id };
      const { items } = await works.list(queue, { limit: 5, modules });
      return items.map((work) => work.toJSON().eventTypes);
    };
    expect(await typesFor("PIPELINE")).toEqual([row!.event_types]);
    expect(await typesFor("PIPELINE", "INBOX")).toEqual([
      [...row!.event_types, "chat.deleted"],
    ]);
  });

  it("with the module of a deal off, what waits about it does not go", async () => {
    const agent = await addAgent("a");
    await happen(change(randomUUID(), agent));
    await prisma.account_feature.deleteMany({
      where: { account_id: accountId, key: "PIPELINE" },
    });
    await goOut(agent);
    expect(sentTo(agent)).toHaveLength(0);
  });

  it("one that confirms has half an hour, then no answer, and may still finish", async () => {
    const agent = await addAgent("a", { confirmsDone: true });
    await happen(change(randomUUID(), agent));
    await goOut(agent);
    const [work] = await rows(agent);
    expect(work!.expires_at!.getTime()).toBeGreaterThan(
      Date.now() + 29 * 60_000,
    );
    await prisma.agent_work.update({
      where: { id: work!.id },
      data: { expires_at: new Date(Date.now() - 1000) },
    });
    await sweep.execute();
    await goOut(agent);
    expect(await rows(agent)).toMatchObject([{ status: "no_answer" }]);
    expect(sentTo(agent)).toHaveLength(1);
    await finish.execute({
      accountId,
      agentId: agent.id,
      workId: work!.id,
      summary: null,
    });
    expect(await rows(agent)).toMatchObject([{ status: "done" }]);
  });

  it("nothing of a pause comes later", async () => {
    const agent = await addAgent("a");
    const queue = { accountId, agentId: agent.id };
    await happen(change(randomUUID(), agent));
    await agents.update(accountId, agent.id, { queuePaused: true });
    await works.discard(queue, "paused");
    await happen(change(randomUUID(), agent));
    await agents.update(accountId, agent.id, { queuePaused: false });
    await goOut(agent);
    expect(sentTo(agent)).toEqual([]);
    expect(await rows(agent)).toMatchObject([
      { status: "discarded", error: "paused" },
    ]);
    await happen(change(randomUUID(), agent));
    await goOut(agent);
    expect(sentTo(agent)).toHaveLength(1);
  });

  it.each(["AI_ACTIONS", "MCP"])(
    "with %s off nothing is gathered, sent or taken",
    async (key) => {
      const agent = await addAgent("a");
      await happen(change(randomUUID(), agent));
      await makeDue();
      await prisma.account_feature.deleteMany({
        where: { account_id: accountId, key },
      });
      await happen(change(randomUUID(), agent));
      await goOut(agent);
      expect(sentTo(agent)).toEqual([]);
      expect(await next.execute(agent)).toMatchObject({ isPaused: true });
      await sweep.execute();
      expect(await rows(agent)).toMatchObject([
        { status: "discarded", error: "module_off" },
      ]);
    },
  );

  it("an address that is gone pauses the queue, puts it away and tells the ADMIN", async () => {
    await prisma.user.create({
      data: {
        account_id: accountId,
        memberships: { create: { account_id: accountId, role: "ADMIN" } },
        name: "Bia",
        email: `${randomUUID()}@db.spec`,
      },
    });
    const agent = await addAgent("a");
    sender.result = {
      ok: false,
      retryable: false,
      statusCode: 410,
      error: "http_error",
    };
    await happen(change(randomUUID(), agent));
    await goOut(agent);
    await happen(change(randomUUID(), agent));
    expect(await rows(agent)).toMatchObject([
      { status: "failed", error: "http_error" },
    ]);
    const paused = await agents.findById(accountId, agent.id);
    expect(paused!.toJSON().queuePaused?.reason).toBe("gone");
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it("with its URL taken away, what was on the way waits for the agent", async () => {
    const agent = await addAgent("a");
    await happen(change(randomUUID(), agent));
    await makeDue();
    await dispatch.execute({ accountId, agentId: agent.id });
    await agents.update(accountId, agent.id, {
      responseWebhookUrl: null,
      responseWebhookSecret: null,
    });
    await goOut(agent);
    expect(sender.sent).toEqual([]);
    const { work } = await next.execute(agent);
    expect(work!.eventId).toBe((await rows(agent))[0]!.id);
  });

  it("the answer to a request goes once, with its own body, whatever else is out", async () => {
    const agent = await addAgent("a");
    const action = await actions.create({
      accountId,
      agentId: agent.id,
      tokenId: null,
      kind: "send_message",
      mode: "approval",
      status: "pending",
      title: "Enviar mensagem",
      args: {},
      code: "1234",
    });
    await prisma.ai_action.update({
      where: { id: action!.id },
      data: {
        status: "REFUSED",
        decided_at: new Date(),
        decided_via: "DASHBOARD",
      },
    });
    await answer.execute(accountId, action!.id);
    await answer.execute(accountId, action!.id);
    await goOut(agent);
    const [work, ...others] = await rows(agent);
    expect(others).toEqual([]);
    expect(work).toMatchObject({ status: "done", subject_type: "action" });
    expect(sender.sent.map(({ event }) => event)).toMatchObject([
      {
        eventId: `${action!.id}:decided`,
        type: "action.decided",
        data: { workId: work!.id, decision: "refused", result: null },
      },
    ]);
    // Sent again by hand: the same id, so the receiver knows it.
    await prisma.agent_work.update({
      where: { id: work!.id },
      data: { status: "failed" },
    });
    expect(await works.resend({ accountId, agentId: agent.id }, work!.id)).toBe(
      true,
    );
    await goOut(agent);
    expect(sender.sent.map(({ event }) => event.eventId)).toEqual([
      `${action!.id}:decided`,
      `${action!.id}:decided`,
    ]);
  });
});
