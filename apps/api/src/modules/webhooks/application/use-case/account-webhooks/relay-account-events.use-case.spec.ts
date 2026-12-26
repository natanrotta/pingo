import { PLATFORM_FEATURES, type PlatformFeature } from "@pingo/shared-types";
import type { IAccountEventFeedRepository } from "@modules/activity/domain/repository/account-event-feed-repository.interface";
import type { AccountEventRecord } from "@modules/activity/domain/value-object/event-message";
import type { IAccountEventRelayRepository } from "@modules/webhooks/domain/repository/account-event-relay-repository.interface";
import { mockAgentQueueJobs } from "@modules/ai-actions/test/mock-agent-works.repository";
import type { AgentGatherer } from "@modules/webhooks/application/service/agent-gatherer";
import { BATCH_QUIET_MS } from "@modules/webhooks/domain/value-object/event-batch";
import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";
import {
  mockAccountWebhooksRepository,
  mockAudience,
  mockEventDeliveryQueue,
} from "@modules/webhooks/test/mock-account-webhooks.repository";
import { RelayAccountEventsUseCase } from "./relay-account-events.use-case";

const ACCOUNT = "account-1";
const NOW = new Date("2026-12-25T12:00:00Z");
const DUE = new Date(NOW.getTime() + BATCH_QUIET_MS);

let written = 0;
const event = (
  type: AccountEventRecord["type"],
  subject: Partial<AccountEventRecord["subject"]> = {},
  data: Partial<AccountEventRecord> = {},
): AccountEventRecord => ({
  id: `e${++written}`,
  seq: null,
  type,
  actor: null,
  source: "dashboard",
  subject: {
    contactId: null,
    dealId: null,
    pipelineId: null,
    chatId: null,
    campaignId: null,
    assignee: null,
    aiActionId: null,
    batchId: null,
    ...subject,
  },
  payload:
    type === "deal.lost"
      ? { reason: null }
      : type === "chat.started"
        ? { chatId: "c", channel: "WHATSAPP", by: "contact" }
        : {},
  occurredAt: NOW,
  ...data,
});

const setup = (events: AccountEventRecord[], lastSeq = 0) => {
  const waiting = [...events];
  let position = lastSeq;
  const feed = {
    list: vi.fn<IAccountEventFeedRepository["list"]>().mockResolvedValue([]),
    findByIds: vi.fn<IAccountEventFeedRepository["findByIds"]>(),
    lastSeq: vi.fn(async () => position),
    listUnnumbered: vi.fn(async (_account: string, limit: number) =>
      waiting.slice(0, limit),
    ),
    purgeMessages: vi.fn<IAccountEventFeedRepository["purgeMessages"]>(),
  };
  const relays = {
    ...mockAudience(),
    pending: vi.fn(async () => []),
    listBatches: vi
      .fn<IAccountEventRelayRepository["listBatches"]>()
      .mockResolvedValue([]),
    countBatch: vi
      .fn<IAccountEventRelayRepository["countBatch"]>()
      .mockResolvedValue([]),
    activeModules: vi.fn(async (): Promise<PlatformFeature[]> => [
      ...PLATFORM_FEATURES,
    ]),
    fanOut: vi.fn<IAccountEventRelayRepository["fanOut"]>(
      async ({ eventIds }) => {
        waiting.splice(0, eventIds.length);
        position += eventIds.length;
        return true;
      },
    ),
  };
  const webhooks = mockAccountWebhooksRepository();
  const queue = mockEventDeliveryQueue();
  const gather = vi.fn<AgentGatherer["gather"]>().mockResolvedValue([]);
  const agents = mockAgentQueueJobs();
  const sut = new RelayAccountEventsUseCase(
    feed,
    relays,
    webhooks,
    queue,
    { gather } as unknown as AgentGatherer,
    agents,
  );
  return { sut, feed, relays, webhooks, queue, gather, agents };
};

describe("RelayAccountEventsUseCase", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => vi.useRealTimers());

  it("numbers the events and gives each webhook the ones it chose", async () => {
    const won = event("deal.won", { pipelineId: "p1" });
    const lost = event("deal.lost", { pipelineId: "p2" });
    const { sut, relays, webhooks, queue } = setup([won, lost], 41);
    webhooks.listListening.mockResolvedValue([
      makeAccountWebhook({ id: "w1", eventTypes: ["deal.won", "deal.lost"] }),
      makeAccountWebhook({
        id: "w2",
        eventTypes: ["deal.won", "deal.lost"],
        pipelineIds: ["p2"],
      }),
      makeAccountWebhook({ id: "w3", eventTypes: ["contact.created"] }),
    ]);

    expect(await sut.execute(ACCOUNT)).toBeNull();
    const [fanOut] = relays.fanOut.mock.calls[0]!;
    expect(fanOut).toMatchObject({
      accountId: ACCOUNT,
      fromSeq: 41,
      eventIds: [won.id, lost.id],
      open: [],
      closed: [],
    });
    expect(
      fanOut.deliveries.map(({ webhookId, seq, event: { eventId } }) => [
        webhookId,
        seq,
        eventId,
      ]),
    ).toEqual([
      ["w1", 42, won.id],
      ["w1", 43, lost.id],
      ["w2", 43, lost.id],
    ]);
    expect(queue.deliver.mock.calls.map(([work]) => work)).toEqual([
      { accountId: ACCOUNT, webhookId: "w1" },
      { accountId: ACCOUNT, webhookId: "w2" },
    ]);
  });

  it("saves the works of the agents with the events, and wakes each when its first is due", async () => {
    const { sut, relays, gather, agents } = setup([event("deal.won")]);
    const work = (agentId: string, ms: number) => ({
      agentId,
      subject: { type: "deal" as const, id: `d${ms}` },
      eventIds: ["e"],
      eventTypes: ["deal.won" as const],
      dueAt: new Date(NOW.getTime() + ms),
      gatherUntil: null,
    });
    const works = [work("g1", 15_000), work("g1", 2000), work("g2", 15_000)];
    gather.mockResolvedValue(works);
    await sut.execute(ACCOUNT);
    expect(relays.fanOut.mock.calls[0]![0].works).toEqual(works);
    expect(agents.dispatch.mock.calls).toEqual([
      [{ accountId: ACCOUNT, agentId: "g1" }, works[1]!.dueAt],
      [{ accountId: ACCOUNT, agentId: "g2" }, works[2]!.dueAt],
    ]);
  });

  it("wakes nobody when another process has the account", async () => {
    const { sut, relays, gather, agents } = setup([event("deal.won")]);
    gather.mockResolvedValue([
      {
        agentId: "g1",
        subject: { type: "deal", id: "d" },
        eventIds: ["e"],
        eventTypes: ["deal.won" as const],
        dueAt: NOW,
        gatherUntil: null,
      },
    ]);
    relays.fanOut.mockResolvedValue(false);
    await sut.execute(ACCOUNT);
    expect(agents.dispatch).not.toHaveBeenCalled();
  });

  it("numbers with nobody listening, and delivers nothing of before they listened", async () => {
    const nobody = setup([event("deal.won")]);
    await nobody.sut.execute(ACCOUNT);
    expect(nobody.relays.fanOut.mock.calls[0]![0].eventIds).toHaveLength(1);

    const late = setup([event("deal.won")]);
    late.webhooks.listListening.mockResolvedValue([
      makeAccountWebhook({ listensSince: new Date(NOW.getTime() + 1) }),
    ]);
    await late.sut.execute(ACCOUNT);
    for (const { relays, queue } of [nobody, late]) {
      expect(relays.fanOut.mock.calls[0]![0].deliveries).toEqual([]);
      expect(queue.deliver).not.toHaveBeenCalled();
    }
  });

  it("tells nobody of a module that is off, nor of a channel", async () => {
    const chat = (channel: "WHATSAPP" | "INSTAGRAM") =>
      event(
        "chat.assigned",
        { chatId: "c1" },
        {
          payload: {
            to: null,
            from: null,
            taken: false,
            channel,
            chatId: "c1",
          },
        },
      );
    const read = chat("INSTAGRAM");
    const { sut, relays, webhooks } = setup([
      event("deal.won"),
      event("deal.won", { batchId: "b1" }),
      chat("WHATSAPP"),
      read,
    ]);
    relays.activeModules.mockResolvedValue(["CONTACTS", "INBOX", "INSTAGRAM"]);
    webhooks.listListening.mockResolvedValue([
      makeAccountWebhook({ eventTypes: ["deal.won", "chat.assigned"] }),
    ]);
    await sut.execute(ACCOUNT);
    const { eventIds, deliveries, open } = relays.fanOut.mock.calls[0]![0];
    expect(eventIds).toHaveLength(4);
    expect(open).toEqual([]);
    expect(deliveries.map((d) => d.event.eventId)).toEqual([read.id]);
  });

  it("holds a mass operation, and comes back when it may be over", async () => {
    const batch = { batchId: "b1", pipelineId: "p1" };
    const { sut, relays, webhooks } = setup(
      [event("deal.won", batch), event("deal.won", batch)],
      9,
    );
    webhooks.listListening.mockResolvedValue([makeAccountWebhook()]);

    expect(await sut.execute(ACCOUNT)).toEqual(DUE);
    expect(relays.fanOut.mock.calls[0]![0]).toMatchObject({
      deliveries: [],
      open: [{ batchId: "b1", fromSeq: 10, lastSeq: 11, dueAt: DUE }],
    });
  });

  it("extends a batch that goes on, and follows none when nobody listens", async () => {
    const open = { batchId: "b1", fromSeq: 3, lastSeq: 9, dueAt: NOW };
    const on = setup([event("deal.won", { batchId: "b1" })], 9);
    on.relays.listBatches.mockResolvedValue([open]);
    on.webhooks.listListening.mockResolvedValue([makeAccountWebhook()]);
    expect(await on.sut.execute(ACCOUNT)).toEqual(DUE);
    expect(on.relays.fanOut.mock.calls[0]![0]).toMatchObject({
      open: [{ batchId: "b1", fromSeq: 3, lastSeq: 10, dueAt: DUE }],
      closed: [],
    });

    const off = setup([event("deal.won", { batchId: "b1" })]);
    expect(await off.sut.execute(ACCOUNT)).toBeNull();
    expect(off.relays.fanOut.mock.calls[0]![0].open).toEqual([]);
  });

  it("tells a batch once to each webhook, with what it hears of it", async () => {
    const { sut, feed, relays, webhooks } = setup([], 12);
    relays.listBatches.mockResolvedValue([
      { batchId: "b1", fromSeq: 10, lastSeq: 12, dueAt: NOW },
    ]);
    feed.list.mockResolvedValue([
      {
        ...event("deal.stage_moved", { batchId: "b1" }),
        seq: 10,
        actor: { type: "user", id: "u1" },
      },
    ]);
    relays.countBatch.mockResolvedValue([
      { type: "deal.stage_moved", pipelineId: "p1", count: 2 },
      { type: "deal.stage_moved", pipelineId: "p2", count: 3 },
      { type: "deal.won", pipelineId: "p1", count: 1 },
    ]);
    webhooks.listListening.mockResolvedValue([
      makeAccountWebhook({ id: "all", eventTypes: ["deal.stage_moved"] }),
      makeAccountWebhook({
        id: "one",
        eventTypes: ["deal.stage_moved", "deal.won"],
        pipelineIds: ["p1"],
      }),
      makeAccountWebhook({ id: "none", eventTypes: ["contact.created"] }),
    ]);

    expect(await sut.execute(ACCOUNT)).toBeNull();
    const { deliveries, closed } = relays.fanOut.mock.calls[0]![0];
    expect(closed).toEqual(["b1"]);
    expect(
      deliveries.map(({ webhookId, event: { data } }) => [webhookId, data]),
    ).toEqual([
      ["all", { batchId: "b1", counts: { "deal.stage_moved": 5 } }],
      [
        "one",
        { batchId: "b1", counts: { "deal.stage_moved": 2, "deal.won": 1 } },
      ],
    ]);
    expect(deliveries[0]).toMatchObject({
      seq: 12,
      eventType: "batch.completed",
      event: { eventId: "b1:12", actor: { type: "user", id: "u1" } },
    });
  });

  it("tells who came in the middle of a batch only what came after", async () => {
    const { sut, feed, relays, webhooks } = setup([], 12);
    const batch = { batchId: "b1", fromSeq: 10, lastSeq: 12, dueAt: NOW };
    const since = new Date(NOW.getTime() + 1);
    relays.listBatches.mockResolvedValue([batch]);
    feed.list.mockResolvedValue([
      { ...event("deal.won", { batchId: "b1" }), seq: 10 },
    ]);
    relays.countBatch.mockImplementation(async (_account, _batch, reading) => [
      {
        type: "deal.won",
        pipelineId: "p1",
        count: reading.since === since ? 1 : 3,
      },
    ]);
    webhooks.listListening.mockResolvedValue([
      makeAccountWebhook({ id: "all", eventTypes: ["deal.won"] }),
      makeAccountWebhook({
        id: "later",
        eventTypes: ["deal.won"],
        listensSince: since,
      }),
    ]);
    await sut.execute(ACCOUNT);
    expect(
      relays.fanOut.mock.calls[0]![0].deliveries.map(
        ({ webhookId, event: { data } }) => [webhookId, data],
      ),
    ).toEqual([
      ["all", { batchId: "b1", counts: { "deal.won": 3 } }],
      ["later", { batchId: "b1", counts: { "deal.won": 1 } }],
    ]);
  });

  it("leaves a batch with nobody listening: who comes back starts another", async () => {
    const { sut, relays } = setup([event("deal.won", { batchId: "b1" })], 9);
    relays.listBatches.mockResolvedValue([
      { batchId: "b1", fromSeq: 3, lastSeq: 9, dueAt: DUE },
    ]);
    expect(await sut.execute(ACCOUNT)).toBeNull();
    expect(relays.fanOut.mock.calls[0]![0]).toMatchObject({
      deliveries: [],
      open: [],
      closed: ["b1"],
    });
  });

  it("the rows of a chat's start are one event, not a mass operation", async () => {
    const start = { batchId: "s1", contactId: "c1" };
    const { sut, relays, webhooks } = setup([
      event("chat.started", { ...start, dealId: "d1" }),
      event("chat.started", { ...start, dealId: "d2" }),
    ]);
    webhooks.listListening.mockResolvedValue([
      makeAccountWebhook({ eventTypes: ["chat.started"] }),
    ]);
    await sut.execute(ACCOUNT);
    const { deliveries, open } = relays.fanOut.mock.calls[0]![0];
    expect(open).toEqual([]);
    // The unique key of a webhook and an event keeps one.
    expect(deliveries.map((d) => d.event.eventId)).toEqual(["s1", "s1"]);
  });

  it("goes on while there are more, then gives the turn to another account", async () => {
    const few = setup(Array.from({ length: 450 }, () => event("deal.won")));
    expect(await few.sut.execute(ACCOUNT)).toBeNull();
    expect(few.relays.fanOut).toHaveBeenCalledTimes(3);

    const many = setup(Array.from({ length: 2500 }, () => event("deal.won")));
    expect(await many.sut.execute(ACCOUNT)).toEqual(NOW);
    expect(many.relays.fanOut).toHaveBeenCalledTimes(10);
  });

  it("closes a quiet batch even with full unrelated pages", async () => {
    const { sut, relays, webhooks } = setup(
      Array.from({ length: 2000 }, () => event("deal.won")),
    );
    relays.listBatches.mockResolvedValueOnce([
      { batchId: "quiet", fromSeq: 1, lastSeq: 1, dueAt: NOW },
    ]);
    webhooks.listListening.mockResolvedValue([makeAccountWebhook()]);
    await sut.execute(ACCOUNT);
    expect(relays.fanOut.mock.calls[0]![0].closed).toEqual(["quiet"]);
  });

  it("does not close a batch while its next events may be waiting", async () => {
    const { sut, relays, webhooks } = setup(
      Array.from({ length: 200 }, () => event("deal.won", { batchId: "b1" })),
    );
    relays.listBatches.mockResolvedValue([
      { batchId: "b1", fromSeq: 1, lastSeq: 1, dueAt: NOW },
    ]);
    webhooks.listListening.mockResolvedValue([makeAccountWebhook()]);
    await sut.execute(ACCOUNT);
    expect(relays.fanOut.mock.calls[0]![0].closed).toEqual([]);
    expect(relays.fanOut.mock.calls[0]![0].open).toMatchObject([
      { batchId: "b1", dueAt: DUE },
    ]);
  });

  it("leaves the account to the process that got there first", async () => {
    const { sut, relays, webhooks, queue } = setup([event("deal.won")]);
    webhooks.listListening.mockResolvedValue([makeAccountWebhook()]);
    relays.fanOut.mockResolvedValueOnce(false);
    expect(await sut.execute(ACCOUNT)).toBeNull();
    expect(queue.deliver).not.toHaveBeenCalled();
  });

  it("with nothing new, saves nothing", async () => {
    const { sut, relays } = setup([]);
    expect(await sut.execute(ACCOUNT)).toBeNull();
    expect(relays.fanOut).not.toHaveBeenCalled();
  });
});
