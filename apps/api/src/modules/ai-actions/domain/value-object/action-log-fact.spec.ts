import { actionLogFact } from "./action-log-fact";

const action = {
  id: "act",
  agentId: "ag",
  kind: "move_deal" as const,
  title: "Mover negócio",
};
const byAgent = {
  actor: { type: "agent", agentId: "ag" },
  source: "mcp",
  aiActionId: "act",
};
const byAna = {
  actor: { type: "user", userId: "u1" },
  source: "whatsapp",
  aiActionId: "act",
};
const answer = { decidedVia: "whatsapp", decidedByUserId: "u1" } as const;

describe("actionLogFact", () => {
  it.each([
    [
      { status: "pending" },
      "action.requested",
      { kind: "move_deal", title: "Mover negócio" },
      byAgent,
    ],
    [
      { status: "failed" },
      "action.failed",
      { kind: "move_deal", title: "Mover negócio" },
      byAgent,
    ],
    [
      { status: "handoff_open" },
      "handoff.opened",
      { title: "Mover negócio" },
      byAgent,
    ],
    [
      { status: "approved", ...answer },
      "action.decided",
      { kind: "move_deal", outcome: "approved", via: "whatsapp" },
      byAna,
    ],
    [
      { status: "refused", ...answer },
      "action.decided",
      { kind: "move_deal", outcome: "refused", via: "whatsapp" },
      byAna,
    ],
    [
      { status: "handoff_assumed", ...answer },
      "handoff.assumed",
      { via: "whatsapp" },
      byAna,
    ],
  ] as const)("%o is %s", (change, type, payload, origin) => {
    expect(actionLogFact(action, change)).toEqual({ type, payload, origin });
  });

  it("keeps nothing of one that ran, that the policy refused or that nobody answered", () => {
    expect(actionLogFact(action, { status: "executed" })).toBeNull();
    expect(actionLogFact(action, { status: "blocked" })).toBeNull();
    expect(actionLogFact(action, { status: "approved" })).toBeNull();
  });
});
