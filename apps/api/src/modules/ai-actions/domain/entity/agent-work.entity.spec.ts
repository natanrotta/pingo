import { AgentWork, type AgentWorkProps } from "./agent-work.entity";

const NOW = new Date("2026-12-25T12:00:00Z");

const work = (overrides: Partial<AgentWorkProps> = {}): AgentWork =>
  new AgentWork({
    id: "w1",
    subject: { type: "deal", id: "d1" },
    label: "Ana",
    state: "gathering",
    events: [{ id: "e1", type: "deal.won", occurredAt: NOW }],
    eventTypes: ["deal.won", "deal.updated"],
    eventCount: 7,
    dueAt: new Date(NOW.getTime() + 15_000),
    attempts: 0,
    error: null,
    summary: null,
    actions: [],
    createdAt: NOW,
    deliveredAt: null,
    finishedAt: null,
    ...overrides,
  });

describe("AgentWork", () => {
  it("shows what it is about, its first events and how many there are", () => {
    expect(work().toJSON(NOW)).toEqual({
      id: "w1",
      subject: { type: "deal", id: "d1", label: "Ana" },
      status: "gathering",
      events: [
        { id: "e1", type: "deal.won", occurredAt: "2026-12-25T12:00:00.000Z" },
      ],
      eventTypes: ["deal.won", "deal.updated"],
      eventCount: 7,
      attempts: 0,
      error: null,
      summary: null,
      createdAt: "2026-12-25T12:00:00.000Z",
      dueAt: "2026-12-25T12:00:15.000Z",
      deliveredAt: null,
      finishedAt: null,
      canResend: false,
      via: null,
      confirmedAt: null,
      requiresConfirmation: null,
      actions: [],
    });
  });

  it("is in the queue once it is due, and while it is being sent", () => {
    expect(work({ dueAt: NOW }).toJSON(NOW).status).toBe("queued");
    expect(work({ state: "sending" }).toJSON(NOW).status).toBe("queued");
    // One that is held says so, whatever its time.
    expect(work({ state: "held", dueAt: NOW }).toJSON(NOW).status).toBe("held");
  });

  it.each([
    ["failed", true],
    ["no_answer", true],
    ["discarded", true],
    ["done", false],
    ["delivered", false],
    ["queued", false],
  ] as const)("one that is %s goes again by hand: %s", (state, canResend) => {
    expect(work({ state }).toJSON(NOW).canResend).toBe(canResend);
  });
});
