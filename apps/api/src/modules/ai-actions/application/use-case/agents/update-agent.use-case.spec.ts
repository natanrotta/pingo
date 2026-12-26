import {
  freshAgent,
  seedRequest,
  setupAgents,
  who,
} from "@modules/ai-actions/test/agents-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("UpdateAgentUseCase", () => {
  it("changes only the actions that were sent", async () => {
    const { agents, update } = setupAgents();
    const agent = agents.seed({
      accountId: "a",
      policy: { send_campaign: "blocked" },
    });

    const { agent: saved } = await update.execute({
      ...who,
      agentId: agent.id,
      policy: { lose_deal: "direct" },
      active: false,
    });

    expect(saved.policy.send_campaign).toBe("blocked");
    expect(saved.policy.lose_deal).toBe("direct");
    expect(saved.active).toBe(false);
  });

  it("gives a new secret for a new URL, keeps it for the same, clears both", async () => {
    const { agents, update } = setupAgents();
    const agent = agents.seed({ accountId: "a" });
    const call = (responseWebhookUrl: string | null) =>
      update.execute({ ...who, agentId: agent.id, responseWebhookUrl });

    const first = await call("https://bot.example.com/hook");
    expect(first.responseWebhookSecret).toMatch(/^[0-9a-f]{64}$/);
    const sealed = (await agents.findWebhookDestination("a", agent.id))
      ?.sealedSecret;

    const same = await call("https://bot.example.com/hook");
    expect(same.responseWebhookSecret).toBeUndefined();
    expect(
      (await agents.findWebhookDestination("a", agent.id))?.sealedSecret,
    ).toBe(sealed);

    const cleared = await call(null);
    expect(cleared.agent.responseWebhookUrl).toBeNull();
    expect(await agents.findWebhookDestination("a", agent.id)).toBeNull();
  });

  it("refuses `direct` where it is not allowed, and another account's agent", async () => {
    const { agents, update } = setupAgents();
    const agent = agents.seed({ accountId: "a" });

    await expect(
      update.execute({
        ...who,
        agentId: agent.id,
        policy: { webhooks: "direct" },
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.AGENT_POLICY_DIRECT_NOT_ALLOWED,
    });
    await expect(
      update.execute({
        accountId: "b",
        userId: "u",
        agentId: agent.id,
        name: "x",
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.AGENT_NOT_FOUND,
    });
  });

  it("changes only the events that were sent", async () => {
    const { agents, update } = setupAgents();
    const agent = agents.seed({
      accountId: "a",
      hears: { "deal.won": true },
    });
    const { agent: saved } = await update.execute({
      ...who,
      agentId: agent.id,
      hears: { "deal.lost": true, "action.decided": false },
    });
    expect(saved.hears).toMatchObject({
      "deal.won": true,
      "deal.lost": true,
      "action.decided": false,
      "deal.assigned": false,
    });
  });

  it("puts away what waits when it stops taking work, and again when it is back", async () => {
    const { agents, works, update } = setupAgents();
    const agent = agents.seed({ accountId: "a" });
    const queue = { accountId: "a", agentId: agent.id };
    const change = (data: { active?: boolean; queuePaused?: boolean }) =>
      update.execute({ ...who, agentId: agent.id, ...data });

    const { agent: paused } = await change({ queuePaused: true });
    expect(paused.queuePaused?.reason).toBe("manual");
    expect(works.discard).toHaveBeenCalledExactlyOnceWith(queue, "paused");

    await change({ active: false });
    expect(works.discard).toHaveBeenLastCalledWith(queue, "paused");

    // Before it takes work again: what a stop left behind is not told late.
    const resumed = vi.spyOn(agents, "update");
    await change({ active: true, queuePaused: false });
    expect(works.discard).toHaveBeenLastCalledWith(queue, "agent_off");
    expect(works.discard).toHaveBeenCalledTimes(3);
    expect(works.discard.mock.invocationCallOrder[2]).toBeLessThan(
      resumed.mock.invocationCallOrder[0]!,
    );

    // Working before and after, its queue is its own.
    await change({});
    expect(works.discard).toHaveBeenCalledTimes(3);
  });

  it("turning it off leaves its chats and deals with it", async () => {
    const { create, update, work } = setupAgents();
    const { agent } = await create.execute(freshAgent);
    const saved = await update.execute({
      ...who,
      agentId: agent.id,
      active: false,
    });

    expect(saved.agent.active).toBe(false);
    expect(work.released).toHaveLength(0);
  });

  it("turning it off cancels its requests, and pausing its queue does not", async () => {
    const { create, update, actions } = setupAgents();
    const { agent } = await create.execute(freshAgent);
    const asked = await seedRequest(actions, agent.id);
    const change = (data: { active?: boolean; queuePaused?: boolean }) =>
      update.execute({ ...who, agentId: agent.id, ...data });
    const status = async () => (await actions.findById("a", asked))?.status;

    await change({ queuePaused: true });
    expect(await status()).toBe("pending");
    const { agent: off } = await change({ active: false });
    expect(await status()).toBe("cancelled");
    expect(off.stats.pending).toBe(0);
  });
});
