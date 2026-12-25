import { describe, expect, it } from "vitest";
import { makeAgentWork } from "@/test/factories";
import { workEvents, workMoment } from "./agentWorkDisplay";

describe("agentWorkDisplay", () => {
  it("says each type once, and how many events are not listed", () => {
    const event = (id: string, type: "deal.won" | "deal.updated") => ({
      id,
      type,
      occurredAt: "2026-07-01T10:00:00.000Z",
    });
    expect(
      workEvents(
        makeAgentWork({
          events: [
            event("e1", "deal.updated"),
            event("e2", "deal.won"),
            event("e3", "deal.updated"),
          ],
          eventTypes: ["deal.updated", "deal.won"],
          eventCount: 7,
        }),
      ),
    ).toEqual({ types: ["deal.updated", "deal.won"], more: 4 });
    // The messages of a month ago left the log; what they were stays.
    const old = { eventTypes: ["chat.message_received" as const] };
    expect(
      workEvents(makeAgentWork({ ...old, events: [], eventCount: 3 })),
    ).toEqual({ types: old.eventTypes, more: 0 });
  });

  it("tells when it goes, went or ended", () => {
    const dueAt = "2026-07-01T10:00:00.000Z";
    const due = new Date(dueAt).getTime();
    const keyOf = (work: Parameters<typeof makeAgentWork>[0], now = due) =>
      workMoment(makeAgentWork({ dueAt, ...work }), now).key;
    expect(keyOf({}, due - 1)).toBe("agent.queue.when.goes");
    expect(keyOf({ status: "queued" })).toBe("agent.queue.when.waits");
    expect(keyOf({ status: "delivered", deliveredAt: dueAt })).toBe(
      "agent.queue.when.given",
    );
    expect(keyOf({ status: "no_answer", deliveredAt: dueAt })).toBe(
      "agent.queue.when.given",
    );
    expect(
      keyOf({ status: "done", deliveredAt: dueAt, finishedAt: dueAt }),
    ).toBe("agent.queue.when.ended");
  });
});
