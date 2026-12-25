import {
  queueState,
  waitingWork,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import {
  BRAKE_WINDOW_MS,
  planDispatch,
  workLine,
  type WorkSubject,
} from "./agent-dispatch";

const NOW = new Date("2026-12-25T12:00:00Z");
const LIMITS = { parallel: 2, brake: 3 };
const minutesAgo = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60_000);
const deal: WorkSubject = { type: "deal", id: "d1" };
const givenAt = (subject: WorkSubject, ...minutes: number[]) =>
  minutes.map((ago) => ({ subject, at: minutesAgo(ago) }));
const ids = (works: { id: string }[]) => works.map(({ id }) => id);

describe("planDispatch", () => {
  it("gives one work of a subject at a time, and a few subjects at once", () => {
    const due = [
      waitingWork("a", { subject: deal }),
      waitingWork("again", { subject: deal }),
      waitingWork("b"),
      waitingWork("c"),
    ];
    expect(ids(planDispatch(queueState(due), LIMITS, NOW).give)).toEqual([
      "a",
      "b",
    ]);
    const busy = queueState(due, { out: [deal] });
    expect(ids(planDispatch(busy, LIMITS, NOW).give)).toEqual(["b"]);
  });

  it("the answer to a request goes whatever else the agent has", () => {
    const answer = waitingWork("yes", {
      subject: { type: "action", id: "x" },
      isClosed: true,
    });
    const full = queueState([waitingWork("a"), answer], {
      out: [deal, { type: "chat", id: "c" }],
    });
    expect(ids(planDispatch(full, LIMITS, NOW).give)).toEqual(["yes"]);
    // Nor does it take the place of a subject.
    const idle = queueState([answer, waitingWork("a"), waitingWork("b")], {
      out: [{ type: "action", id: "y" }],
    });
    expect(planDispatch(idle, LIMITS, NOW).give).toHaveLength(3);
  });

  it("holds a subject that went too often, until the hour has room for it", () => {
    const work = waitingWork("a", { subject: deal });
    const state = queueState([work, waitingWork("b")], {
      given: givenAt(deal, 10, 50, 30),
    });
    const until = new Date(minutesAgo(50).getTime() + BRAKE_WINDOW_MS);
    expect(planDispatch(state, LIMITS, NOW)).toEqual({
      give: [expect.objectContaining({ id: "b" })],
      hold: [{ id: "a", until }],
      nextAt: until,
    });
    const room = queueState([work], { given: givenAt(deal, 10, 30) });
    expect(ids(planDispatch(room, LIMITS, NOW).give)).toEqual(["a"]);
  });

  it("does not hold what already went once and comes back", () => {
    const back = waitingWork("a", { subject: deal, isClosed: true });
    const state = queueState([back], { given: givenAt(deal, 1, 2, 3, 4) });
    expect(planDispatch(state, LIMITS, NOW)).toMatchObject({
      give: [back],
      hold: [],
    });
  });

  it("counts every mass operation as one subject", () => {
    const batch = (id: string): WorkSubject => ({ type: "batch", id });
    const state = queueState([waitingWork("a", { subject: batch("4") })], {
      given: ["1", "2", "3"].flatMap((id) => givenAt(batch(id), 5)),
    });
    expect(ids(planDispatch(state, LIMITS, NOW).hold)).toEqual(["a"]);
    // Two that are due together count for each other too.
    const together = queueState(
      [
        waitingWork("a", { subject: batch("4") }),
        waitingWork("b", { subject: batch("5") }),
      ],
      { given: ["1", "2"].flatMap((id) => givenAt(batch(id), 5)) },
    );
    const plan = planDispatch(together, LIMITS, NOW);
    expect([ids(plan.give), ids(plan.hold)]).toEqual([["a"], ["b"]]);
  });

  it("looks again when the next one is due, or sooner for one it holds", () => {
    const nextDueAt = new Date(NOW.getTime() + 60_000);
    expect(planDispatch(queueState([], { nextDueAt }), LIMITS, NOW)).toEqual({
      give: [],
      hold: [],
      nextAt: nextDueAt,
    });
    // One that only waits for its turn is looked at when a turn ends.
    const waits = queueState([waitingWork("a", { subject: deal })], {
      out: [deal],
    });
    expect(planDispatch(waits, LIMITS, NOW).nextAt).toBeNull();
  });
});

it("a line is the subject, whatever it is", () => {
  expect(workLine(deal)).toBe("deal:d1");
});
