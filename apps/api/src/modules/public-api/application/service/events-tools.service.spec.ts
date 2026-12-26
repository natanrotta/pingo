import { described } from "@modules/public-api/test/described-answer";
import {
  DEVICE_TYPES,
  HISTORY_EVENT_TYPES,
  type PlatformFeature,
} from "@pingo/shared-types";
import type { IAccountEventFeedRepository } from "@modules/activity/domain/repository/account-event-feed-repository.interface";
import type { AccountEventRecord } from "@modules/activity/domain/value-object/event-message";
import { EVENTS_TOOLS } from "./events-tools.service";

const feed = vi.hoisted(() => ({
  list: vi.fn<IAccountEventFeedRepository["list"]>(),
  lastSeq: vi.fn<IAccountEventFeedRepository["lastSeq"]>(),
}));
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: () => feed },
}));

const DEAL = "7b0a3c0e-58f4-4a55-9b5e-0c5a0e3a6c11";
const event = (seq: number): AccountEventRecord & { seq: number } => ({
  id: `e${seq}`,
  seq,
  type: "action.requested",
  actor: null,
  source: "mcp",
  subject: {
    contactId: null,
    dealId: DEAL,
    pipelineId: null,
    chatId: null,
    campaignId: null,
    assignee: null,
    aiActionId: "a1",
    batchId: null,
  },
  payload: { kind: "send_message", title: "Responder Bia" },
  occurredAt: new Date("2026-12-25T12:00:00Z"),
});

describe("events_list", () => {
  const call = async (args: object, features?: PlatformFeature[]) => {
    const [content] = await described(EVENTS_TOOLS[0]!).run(args, {
      access: {
        tokenId: "t",
        accountId: "a",
        agentAccess: "all",
        agentIds: [],
        ...(features && { features }),
      },
      agent: null,
      signal: new AbortController().signal,
    });
    const text = content!.type === "text" ? content!.text : "";
    return JSON.parse(text.split("\n").at(-2)!);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    feed.list.mockResolvedValue([]);
    feed.lastSeq.mockResolvedValue(0);
  });

  it("gives the body the webhooks deliver, without the title an agent wrote", async () => {
    feed.list.mockResolvedValue([event(7)]);
    feed.lastSeq.mockResolvedValue(7);
    expect(await call({ dealId: DEAL })).toEqual({
      events: [
        {
          eventId: "e7",
          type: "action.requested",
          seq: 7,
          timestamp: "2026-12-25T12:00:00.000Z",
          actor: null,
          source: "mcp",
          data: { ...event(7).subject, kind: "send_message" },
        },
      ],
      cursor: 7,
      hasMore: false,
    });
    expect(feed.list).toHaveBeenCalledExactlyOnceWith("a", {
      dealId: DEAL,
      limit: 50,
      types: HISTORY_EVENT_TYPES,
      channels: DEVICE_TYPES,
    });
  });

  it("gives the messages only when they are asked for by name", async () => {
    await call({ types: ["chat.message_received", "chat.assigned"] });
    expect(feed.list.mock.calls[0]![1].types).toEqual([
      "chat.assigned",
      "chat.message_received",
    ]);
  });

  it("includes scheduled outcomes only by name and with both modules", async () => {
    const types = ["scheduled_message.failed"];
    await call({});
    await call({ types }, ["INBOX"]);
    await call({ types }, ["INBOX", "SCHEDULED_MESSAGES"]);
    expect(feed.list.mock.calls[0]![1].types).not.toContain(types[0]);
    expect(feed.list.mock.calls[1]![1].types).toEqual([]);
    expect(feed.list.mock.calls[2]![1].types).toEqual(types);
  });

  it("gives the notices of waiting chats only by name", async () => {
    await call({});
    expect(feed.list.mock.calls[0]![1].types).not.toContain("chats.waiting");
    await call({ types: ["chats.waiting"] });
    expect(feed.list.mock.calls[1]![1].types).toEqual(["chats.waiting"]);
  });

  it("a full page goes on from its last event", async () => {
    feed.lastSeq.mockResolvedValue(90);
    feed.list.mockResolvedValue([event(11), event(12)]);
    expect(await call({ after: 10, limit: 2 })).toMatchObject({
      cursor: 12,
      hasMore: true,
    });
    // Without `after` it starts at the end: there is nothing further.
    feed.list.mockResolvedValue([event(89), event(90)]);
    expect(await call({ limit: 2 })).toMatchObject({
      cursor: 90,
      hasMore: false,
    });
  });

  it("a short page has seen everything there was before it was read", async () => {
    feed.lastSeq.mockResolvedValue(90);
    feed.list.mockResolvedValue([event(12)]);
    expect(await call({ after: 10 })).toMatchObject({ cursor: 90 });
    // One that arrived in between is given, and not given again.
    feed.list.mockResolvedValue([event(91)]);
    expect(await call({ after: 10 })).toMatchObject({ cursor: 91 });
    // Never backwards.
    feed.list.mockResolvedValue([]);
    expect(await call({ after: 95 })).toMatchObject({ cursor: 95 });
  });

  it("gives only what the modules of the connection show", async () => {
    await call({}, ["PIPELINE", "INBOX", "INSTAGRAM"]);
    const [, all] = feed.list.mock.calls[0]!;
    expect(all.channels).toEqual(["INSTAGRAM"]);
    expect(new Set(all.types.map((type) => type.split(".")[0]))).toEqual(
      new Set(["deal", "chat"]),
    );
    expect(all.types).not.toContain("deal.tagged");

    await call({ types: ["contact.created", "deal.won"] }, ["PIPELINE"]);
    expect(feed.list.mock.calls[1]![1].types).toEqual(["deal.won"]);
  });
});
