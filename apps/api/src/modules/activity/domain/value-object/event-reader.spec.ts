import type { AccountEventRecord } from "./event-message";
import { EventReader } from "./event-reader";

const event = (type: string, payload: object = {}) =>
  ({ type, payload }) as unknown as AccountEventRecord;

describe("EventReader", () => {
  it("reads the events of its modules, and the tags only with theirs", () => {
    const reader = new EventReader(["PIPELINE"]);
    expect(reader.reads(event("deal.won"))).toBe(true);
    expect(reader.reads(event("deal.tagged"))).toBe(false);
    expect(reader.reads(event("contact.created"))).toBe(false);
    expect(
      new EventReader(["PIPELINE", "TAGS"]).reads(event("deal.tagged")),
    ).toBe(true);
  });

  it("reads the chats of its channels only", () => {
    const reader = new EventReader(["INBOX", "INSTAGRAM"]);
    const started = (channel: string) => event("chat.started", { channel });
    expect(reader.reads(started("INSTAGRAM"))).toBe(true);
    expect(reader.reads(started("WHATSAPP"))).toBe(false);
  });
});
