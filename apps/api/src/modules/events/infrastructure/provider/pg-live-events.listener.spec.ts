import type { LiveEventDTO } from "@pingo/shared-types";
import type { LiveStream } from "@modules/events/domain/provider/live-events-listener.interface";
import { mockLoggerProvider } from "@test/mocks";
import {
  CAMPAIGN_EVENT_WINDOW_MS,
  CampaignEventCoalescer,
  PgLiveEventsListener,
  parseLiveNotice,
} from "./pg-live-events.listener";

// No database here: the connection only hands the notices over.
vi.mock("./pg-listen-connection", () => ({
  PgListenConnection: class {
    start(): void {}
    async stop(): Promise<void> {}
  },
}));

describe("parseLiveNotice", () => {
  it("reads the notice of a trigger", () => {
    expect(
      parseLiveNotice(
        '{"a":"acc","t":"message.created","d":"dev","c":"chat","m":"msg"}',
      ),
    ).toEqual({
      accountId: "acc",
      event: {
        type: "message.created",
        deviceId: "dev",
        chatId: "chat",
        messageId: "msg",
      },
    });
  });

  it("reads which way a new message went, and only for a new message", () => {
    const parse = (payload: string) => parseLiveNotice(payload)?.event;
    expect(
      parse('{"a":"acc","t":"message.created","d":"dev","m":"msg","r":"in"}')
        ?.direction,
    ).toBe("inbound");
    expect(
      parse('{"a":"acc","t":"message.created","d":"dev","m":"msg","r":"out"}')
        ?.direction,
    ).toBe("outbound");
    expect(
      parse('{"a":"acc","t":"message.created","d":"dev","r":"sideways"}'),
    ).not.toHaveProperty("direction");
    expect(
      parse('{"a":"acc","t":"message.updated","d":"dev","r":"in"}'),
    ).not.toHaveProperty("direction");
  });

  it("reads an e-mail campaign of the account, which has no device", () => {
    expect(
      parseLiveNotice('{"a":"acc","t":"email_campaign.updated","e":"camp"}'),
    ).toEqual({
      accountId: "acc",
      event: {
        type: "email_campaign.updated",
        deviceId: null,
        chatId: null,
        messageId: null,
        campaignId: "camp",
      },
    });
  });

  it("reads the deals of an origin, which have no device", () => {
    expect(
      parseLiveNotice('{"a":"acc","t":"deal.updated","p":"pipe"}'),
    ).toEqual({
      accountId: "acc",
      event: {
        type: "deal.updated",
        deviceId: null,
        chatId: null,
        messageId: null,
        pipelineId: "pipe",
      },
    });
  });

  it("reads the progress of an import of contacts, which has no device", () => {
    const progress = {
      id: "imp",
      status: "PROCESSING",
      totalRows: 10,
      processedRows: 4,
      counters: { created: 2, updated: 1, skipped: 1, failed: 0 },
    };
    expect(
      parseLiveNotice(
        JSON.stringify({ a: "acc", t: "contact_import.progress", i: progress }),
      ),
    ).toEqual({
      accountId: "acc",
      event: {
        type: "contact_import.progress",
        deviceId: null,
        chatId: null,
        messageId: null,
        contactImport: progress,
      },
    });
  });

  it("leaves out the ids the notice does not have", () => {
    expect(
      parseLiveNotice('{"a":"acc","t":"device.updated","d":"dev"}')?.event,
    ).toEqual({
      type: "device.updated",
      deviceId: "dev",
      chatId: null,
      messageId: null,
    });
  });

  it("reads the numbers of an import", () => {
    expect(
      parseLiveNotice(
        '{"a":"acc","t":"history_sync.progress","d":"dev","s":{"id":"s-1","status":"RUNNING","done":3,"total":10}}',
      )?.event,
    ).toEqual({
      type: "history_sync.progress",
      deviceId: "dev",
      chatId: null,
      messageId: null,
      historySync: {
        id: "s-1",
        status: "RUNNING",
        done: 3,
        total: 10,
        errorCode: null,
      },
    });
  });

  it.each([
    ["no numbers", '{"a":"acc","t":"history_sync.progress","d":"dev"}'],
    [
      "an unknown status",
      '{"a":"acc","t":"history_sync.progress","d":"dev","s":{"id":"s","status":"LOST","done":0,"total":0}}',
    ],
    [
      "a negative count",
      '{"a":"acc","t":"history_sync.progress","d":"dev","s":{"id":"s","status":"DONE","done":-1,"total":0}}',
    ],
  ])("refuses an import with %s", (_case, payload) => {
    expect(parseLiveNotice(payload)).toBeNull();
  });

  it.each([
    ["not JSON", "{"],
    ["not an object", '"x"'],
    ["null", "null"],
    ["no account", '{"t":"chat.updated","d":"dev"}'],
    ["an unknown type", '{"a":"acc","t":"chat.deleted","d":"dev"}'],
    ["no device", '{"a":"acc","t":"chat.updated"}'],
    ["an empty account", '{"a":"","t":"chat.updated","d":"dev"}'],
    [
      "a campaign event without its campaign",
      '{"a":"acc","t":"email_campaign.updated"}',
    ],
    ["a deal event without its origin", '{"a":"acc","t":"deal.updated"}'],
    [
      "an import event without its numbers",
      '{"a":"acc","t":"contact_import.progress","i":{"id":"imp","status":"PROCESSING","totalRows":1,"processedRows":0}}',
    ],
  ])("refuses %s", (_case, payload) => {
    expect(parseLiveNotice(payload)).toBeNull();
  });
});

const campaignEvent = (campaignId: string): LiveEventDTO => ({
  type: "email_campaign.updated",
  deviceId: null,
  chatId: null,
  messageId: null,
  campaignId,
});

describe("CampaignEventCoalescer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    const delivered: [string, string | undefined][] = [];
    const sut = new CampaignEventCoalescer((accountId, event) =>
      delivered.push([accountId, event.campaignId]),
    );
    return { sut, delivered };
  };

  it("sends the first at once and the rest of the window as one trailing notice", () => {
    const { sut, delivered } = setup();
    for (let i = 0; i < 50; i++) sut.push("acc", campaignEvent("c1"));
    expect(delivered).toEqual([["acc", "c1"]]);

    vi.advanceTimersByTime(CAMPAIGN_EVENT_WINDOW_MS - 1);
    expect(delivered).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(delivered).toEqual([
      ["acc", "c1"],
      ["acc", "c1"],
    ]);

    // The trailing one opened a window: one in it waits for its end.
    sut.push("acc", campaignEvent("c1"));
    expect(delivered).toHaveLength(2);
    vi.advanceTimersByTime(CAMPAIGN_EVENT_WINDOW_MS);
    expect(delivered).toHaveLength(3);
  });

  it("ends a quiet window without a notice, and the next goes at once", () => {
    const { sut, delivered } = setup();
    sut.push("acc", campaignEvent("c1"));
    vi.advanceTimersByTime(CAMPAIGN_EVENT_WINDOW_MS * 3);
    expect(delivered).toHaveLength(1);
    sut.push("acc", campaignEvent("c1"));
    expect(delivered).toHaveLength(2);
  });

  it("keeps a window per campaign and per account", () => {
    const { sut, delivered } = setup();
    sut.push("acc", campaignEvent("c1"));
    sut.push("acc", campaignEvent("c2"));
    sut.push("other", campaignEvent("c1"));
    expect(delivered).toEqual([
      ["acc", "c1"],
      ["acc", "c2"],
      ["other", "c1"],
    ]);
  });

  it("drops what waits when it stops", () => {
    const { sut, delivered } = setup();
    sut.push("acc", campaignEvent("c1"));
    sut.push("acc", campaignEvent("c1"));
    sut.stop();
    vi.advanceTimersByTime(CAMPAIGN_EVENT_WINDOW_MS * 2);
    expect(delivered).toHaveLength(1);
  });
});

describe("PgLiveEventsListener", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const tab = () => {
    const events: LiveEventDTO[] = [];
    const stream: LiveStream = {
      send: (event) => void events.push(event),
      resync: () => undefined,
      end: () => undefined,
    };
    return { stream, events };
  };
  const notify = (sut: PgLiveEventsListener, payload: object) =>
    sut["dispatch"](JSON.stringify(payload));

  it("coalesces the notices of a campaign, and only those", async () => {
    const sut = new PgLiveEventsListener(mockLoggerProvider());
    const { stream, events } = tab();
    sut.subscribe("acc", stream);
    for (let i = 0; i < 3; i++) {
      notify(sut, { a: "acc", t: "email_campaign.updated", e: "c1" });
      notify(sut, { a: "acc", t: "device.updated", d: "dev" });
    }
    expect(events.map((event) => event.type)).toEqual([
      "email_campaign.updated",
      "device.updated",
      "device.updated",
      "device.updated",
    ]);
    vi.advanceTimersByTime(CAMPAIGN_EVENT_WINDOW_MS);
    expect(events.at(-1)).toEqual(campaignEvent("c1"));
    expect(events).toHaveLength(5);

    // Shut down, a waiting notice never goes.
    notify(sut, { a: "acc", t: "email_campaign.updated", e: "c1" });
    await sut.shutdown();
    vi.advanceTimersByTime(CAMPAIGN_EVENT_WINDOW_MS * 2);
    expect(events).toHaveLength(5);
  });
});
