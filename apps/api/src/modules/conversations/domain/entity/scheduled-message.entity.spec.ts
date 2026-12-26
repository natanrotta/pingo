import { makeScheduledMessage } from "@modules/conversations/test/scheduled-message.factory";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const text = (code: string) => `why ${code}`;

describe("ScheduledMessage", () => {
  it("serializes one that waits, with no error", () => {
    const message = makeScheduledMessage({
      id: "s1",
      chatId: "c1",
      deviceId: "d1",
      body: "Bom dia!",
      scheduledAt: new Date("2026-12-12T12:00:00.000Z"),
      createdAt: new Date("2026-12-08T10:00:00.000Z"),
    });
    expect(message.toJSON(text)).toEqual({
      id: "s1",
      chatId: "c1",
      deviceId: "d1",
      body: "Bom dia!",
      author: { type: "user", id: "user-1", name: "Bia" },
      cancelOnReply: false,
      scheduledAt: "2026-12-12T12:00:00.000Z",
      status: "SCHEDULED",
      messageId: null,
      error: null,
      createdAt: "2026-12-08T10:00:00.000Z",
    });
  });

  it("knows which agent scheduled it", () => {
    const author = { type: "agent", id: "g1", name: "SDR", color: 3 } as const;
    const message = makeScheduledMessage({ author, cancelOnReply: true });
    expect(message.isOfAgent("g1")).toBe(true);
    expect(message.isOfAgent("g2")).toBe(false);
    expect(makeScheduledMessage().isOfAgent("user-1")).toBe(false);
    expect(message.toJSON(text)).toMatchObject({ author, cancelOnReply: true });
  });

  it("words the code of a failure for who reads it", () => {
    const failed = makeScheduledMessage({
      status: "FAILED",
      error: "WINDOW_CLOSED",
    });
    expect(failed.toJSON(text).error).toEqual({
      code: "WINDOW_CLOSED",
      message: "why WINDOW_CLOSED",
    });
  });

  it("never serializes its account or its lease", () => {
    const json = makeScheduledMessage({ claimedAt: NOW }).toJSON(text);
    expect(Object.keys(json)).not.toEqual(
      expect.arrayContaining(["accountId", "claimedAt"]),
    );
  });

  it("names the message it became once sent", () => {
    const sent = makeScheduledMessage({ status: "SENT", messageId: "m1" });
    expect(sent.toJSON(text)).toMatchObject({
      status: "SENT",
      messageId: "m1",
    });
    expect(sent.isOpen).toBe(false);
  });

  it("is open while it waits or after it failed", () => {
    expect(makeScheduledMessage().isOpen).toBe(true);
    expect(makeScheduledMessage({ status: "FAILED", error: "X" }).isOpen).toBe(
      true,
    );
    expect(makeScheduledMessage({ status: "CANCELED" }).isOpen).toBe(false);
  });

  it("is busy for two minutes after a job took it", () => {
    expect(makeScheduledMessage().busyUntil(NOW)).toBeNull();
    expect(
      makeScheduledMessage({ claimedAt: ago(30_000) }).busyUntil(NOW),
    ).toEqual(new Date(NOW.getTime() + 90_000));
    expect(
      makeScheduledMessage({ claimedAt: ago(120_000) }).busyUntil(NOW),
    ).toBeNull();
  });
});
