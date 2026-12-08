import {
  freshAgent,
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
    const sealed = await agents.findWebhookSecret("a", agent.id);

    const same = await call("https://bot.example.com/hook");
    expect(same.responseWebhookSecret).toBeUndefined();
    expect(await agents.findWebhookSecret("a", agent.id)).toBe(sealed);

    const cleared = await call(null);
    expect(cleared.agent.responseWebhookUrl).toBeNull();
    expect(await agents.findWebhookSecret("a", agent.id)).toBeNull();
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
});
