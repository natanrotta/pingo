import { describe, expect, it } from "vitest";
import { makeAgentWork } from "@/test/factories";
import { workMoment } from "./agentWorkDisplay";

describe("agentWorkDisplay", () => {
  it("tells when it goes, went or ended", () => {
    const dueAt = "2026-07-01T10:00:00.000Z";
    const due = new Date(dueAt).getTime();
    const keyOf = (work: Parameters<typeof makeAgentWork>[0], now = due) =>
      workMoment(makeAgentWork({ dueAt, ...work }), now).key;
    expect(keyOf({}, due - 1)).toBe("agent.queue.when.goes");
    expect(keyOf({ status: "queued", attempts: 1 }, due - 1)).toBe(
      "agent.queue.when.check",
    );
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
