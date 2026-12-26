import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { FakeEmailSendQueue } from "@modules/email-marketing/test/fake-email-send-queue";
import { InMemoryEmailWebhookEventsRepository } from "@modules/email-marketing/test/in-memory-email-webhook-events.repository";
import { standardWebhookSignature } from "@modules/email-marketing/util/standard-webhook-signature";
import {
  CLICK_TOLD_AFTER_MS,
  ReceiveEmailWebhookUseCase,
} from "./receive-email-webhook.use-case";

const SECRET = `whsec_${Buffer.alloc(32, 7).toString("base64")}`;
const NOW = new Date("2026-12-06T12:00:00Z");
const TS = String(NOW.getTime() / 1000);

const delivered = (createdAt = "2026-12-06T11:58:00.000Z") =>
  Buffer.from(
    `{"type":"email.delivered","created_at":"${createdAt}","data":{"email_id":"em_1","to":["a@b.com"]}}`,
  );

describe("ReceiveEmailWebhookUseCase", () => {
  let connections: InMemoryEmailConnectionsRepository;
  let events: InMemoryEmailWebhookEventsRepository;
  let queue: FakeEmailSendQueue;
  let sut: ReceiveEmailWebhookUseCase;
  let connectionId: string;
  const warn = vi.fn();
  const debug = vi.fn();
  const deferred = { schedule: vi.fn() };

  const headers = (body: Buffer, id = "msg_1", timestamp = TS) => ({
    id,
    timestamp,
    signature: `v1,${standardWebhookSignature(SECRET, id, timestamp, body)}`,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    connections = new InMemoryEmailConnectionsRepository();
    connectionId = connections.seed({
      accountId: "a",
      webhookId: "wh_1",
      webhookSecret: SECRET,
    }).id;
    events = new InMemoryEmailWebhookEventsRepository();
    events.knownEmails.add("em_1");
    queue = new FakeEmailSendQueue();
    sut = new ReceiveEmailWebhookUseCase(
      connections,
      events,
      queue,
      {
        warn,
        debug,
      } as never,
      deferred,
    );
  });

  it("applies a verified delivery to the connection's account", async () => {
    const body = delivered();
    await expect(
      sut.execute({ connectionId, headers: headers(body), body }, NOW),
    ).resolves.toBe("done");
    expect(events.applied).toEqual([
      expect.objectContaining({
        accountId: "a",
        webhookId: "msg_1",
        type: "email.delivered",
        change: {
          target: "recipient",
          emailId: "em_1",
          change: {
            kind: "delivered",
            at: new Date("2026-12-06T11:58:00.000Z"),
          },
        },
      }),
    ]);
  });

  it("tells a click only later, and asks for it before saving it", async () => {
    const body = Buffer.from(
      '{"type":"email.clicked","created_at":"2026-12-06T11:58:00.000Z","data":{"email_id":"em_1","click":{"timestamp":"2026-12-06T11:57:59.000Z","link":"https://loja.com/a"}}}',
    );
    const apply = vi.spyOn(events, "applyInternal");
    await sut.execute({ connectionId, headers: headers(body), body }, NOW);
    expect(queue.clicks).toEqual([
      {
        click: {
          accountId: "a",
          emailId: "em_1",
          at: new Date("2026-12-06T11:57:59.000Z"),
        },
        runAt: new Date(NOW.getTime() + CLICK_TOLD_AFTER_MS),
      },
    ]);
    expect(queue.tellClickAt.mock.invocationCallOrder[0]).toBeLessThan(
      apply.mock.invocationCallOrder[0] ?? 0,
    );

    const other = delivered();
    await sut.execute(
      { connectionId, headers: headers(other, "msg_2"), body: other },
      NOW,
    );
    expect(queue.clicks).toHaveLength(1);
  });

  it("verifies the raw bytes, not the JSON they say", async () => {
    // As MillionSend may write it: spaced, keys in its own order, unicode.
    const raw = Buffer.from(
      '{ "data": {"email_id": "em_1", "subject": "Ol\u00e1"},\n  "type": "email.delivered", "created_at": "2026-12-06T11:58:00.000Z" }',
    );
    const reserialized = Buffer.from(
      JSON.stringify(JSON.parse(raw.toString())),
    );
    expect(reserialized.equals(raw)).toBe(false);

    await expect(
      sut.execute(
        { connectionId, headers: headers(raw), body: reserialized },
        NOW,
      ),
    ).resolves.toBe("refused");
    await expect(
      sut.execute({ connectionId, headers: headers(raw), body: raw }, NOW),
    ).resolves.toBe("done");
  });

  it.each([
    ["an unknown connection", "nope", {}],
    ["a missing header", null, { signature: undefined }],
    ["a stale timestamp", null, { timestamp: String(Number(TS) - 301) }],
    ["a future timestamp", null, { timestamp: String(Number(TS) + 301) }],
    ["a wrong signature", null, { signature: "v1,AAAA" }],
  ])("refuses %s", async (_name, otherConnection, override) => {
    const body = delivered();
    const signed = headers(body);
    const merged = { ...signed, ...override };
    // A changed timestamp is re-signed: only its age is wrong.
    if ("timestamp" in override) {
      merged.signature = headers(body, "msg_1", override.timestamp).signature;
    }
    await expect(
      sut.execute(
        {
          connectionId: otherConnection ?? connectionId,
          headers: merged,
          body,
        },
        NOW,
      ),
    ).resolves.toBe("refused");
    expect(events.applied).toHaveLength(0);
  });

  it("refuses a connection without a webhook secret", async () => {
    connections.rows.get("a")!.webhookSecret = null;
    const body = delivered();
    await expect(
      sut.execute({ connectionId, headers: headers(body), body }, NOW),
    ).resolves.toBe("refused");
  });

  it("takes either signature of a rotation", async () => {
    const body = delivered();
    const signature = `v1,${Buffer.alloc(32, 1).toString("base64")} ${headers(body).signature}`;
    await expect(
      sut.execute(
        { connectionId, headers: { ...headers(body), signature }, body },
        NOW,
      ),
    ).resolves.toBe("done");
  });

  it("persists a missing recipient before answering and applies the verified event when its recipient appears", async () => {
    events.knownEmails.clear();
    const body = delivered();
    await expect(
      sut.execute({ connectionId, headers: headers(body), body }, NOW),
    ).resolves.toBe("done");
    expect(deferred.schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "email",
        accountId: "a",
        targetId: connectionId,
      }),
      "msg_1",
    );
    const pending = deferred.schedule.mock.calls[0]![0];
    expect(await sut.retry(pending)).toBe(false);
    expect(events.applied).toHaveLength(0);
    events.knownEmails.add("em_1");
    expect(await sut.retry(pending)).toBe(true);
    expect(events.applied).toHaveLength(1);
  });
  it("does not acknowledge an unknown recipient before durable storage", async () => {
    events.knownEmails.clear();
    deferred.schedule.mockRejectedValueOnce(new Error("storage offline"));
    const body = delivered();
    await expect(
      sut.execute({ connectionId, headers: headers(body), body }, NOW),
    ).rejects.toThrow("storage offline");
  });

  it("accepts and leaves a signed body it cannot read, and records an event it does not use", async () => {
    const junk = Buffer.from("not json");
    await expect(
      sut.execute({ connectionId, headers: headers(junk), body: junk }, NOW),
    ).resolves.toBe("done");
    expect(warn).toHaveBeenCalledOnce();

    const other = Buffer.from(
      '{"type":"contact.created","created_at":"x","data":{}}',
    );
    await expect(
      sut.execute(
        { connectionId, headers: headers(other, "msg_9"), body: other },
        NOW,
      ),
    ).resolves.toBe("done");
    expect(events.applied.at(-1)?.change).toEqual({ target: "none" });
  });
});
