import { AI_ACTION_KINDS, DEFAULT_AGENT_POLICY } from "@pingo/shared-types";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";

describe("Agent", () => {
  it("fills the policy with the catalog's defaults", () => {
    const agent = makeAgent({ policy: { send_campaign: "blocked" } });

    expect(Object.keys(agent.policy)).toHaveLength(AI_ACTION_KINDS.length);
    expect(agent.modeOf("send_campaign")).toBe("blocked");
    expect(agent.modeOf("send_message")).toBe(
      DEFAULT_AGENT_POLICY.send_message,
    );
    expect(agent.policy.lose_deal).toBe("approval");
  });

  it("toJSON carries the webhook URL and never a secret or the account", () => {
    const json = makeAgent({
      responseWebhookUrl: "https://bot.example.com/hook",
    }).toJSON();

    expect(json).toMatchObject({
      id: "agent-1",
      key: "sdr-bot",
      name: "SDR Bot",
      color: 0,
      active: true,
      source: "dashboard",
      responseWebhookUrl: "https://bot.example.com/hook",
      createdAt: "2026-12-01T10:00:00.000Z",
    });
    expect(Object.keys(json)).not.toContain("accountId");
    expect(JSON.stringify(json)).not.toContain("secret");
  });

  it("a new one hears only what became of what it asked for", () => {
    const at = new Date("2026-12-02T10:00:00.000Z");
    const agent = makeAgent();
    expect(agent.isWokenBy("action.decided", at)).toBe(true);
    expect(agent.isWokenBy("deal.assigned", at)).toBe(false);
    expect(agent.toJSON()).toMatchObject({
      hears: { "action.decided": true, "deal.assigned": false },
      reach: { unassigned: false, pipelineIds: [], deviceIds: [] },
      queuePaused: null,
      confirmsDone: false,
    });
  });

  it("nothing wakes it while it is off, paused or deleted, nor what is old", () => {
    const hears = { "deal.won": true };
    const at = new Date("2026-12-02T10:00:00.000Z");
    const queuePaused = { at, reason: "failures" as const };
    expect(makeAgent({ hears }).isWokenBy("deal.won", at)).toBe(true);
    for (const stopped of [
      makeAgent({ hears, active: false }),
      makeAgent({ hears, deletedAt: at }),
      makeAgent({ hears, queuePaused }),
    ]) {
      expect(stopped.takesWork).toBe(false);
      expect(stopped.isWokenBy("deal.won", at)).toBe(false);
    }
    const later = makeAgent({ hears, hearsSince: new Date(at.getTime() + 1) });
    expect(later.isWokenBy("deal.won", at)).toBe(false);
    expect(makeAgent({ queuePaused }).toJSON().queuePaused).toEqual({
      at: "2026-12-02T10:00:00.000Z",
      reason: "failures",
    });
  });

  it("knows when it was deleted", () => {
    expect(makeAgent().isDeleted).toBe(false);
    expect(makeAgent({ deletedAt: new Date() }).isDeleted).toBe(true);
  });
});
