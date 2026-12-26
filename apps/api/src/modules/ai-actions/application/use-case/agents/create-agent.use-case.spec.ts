import { MAX_AGENTS_PER_ACCOUNT } from "@pingo/shared-types";
import {
  freshAgent,
  setupAgents,
} from "@modules/ai-actions/test/agents-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("CreateAgentUseCase", () => {
  it("creates a dashboard agent with a key from its name", async () => {
    const { create, list } = setupAgents();
    const { agent, responseWebhookSecret } = await create.execute(freshAgent);

    expect(agent).toMatchObject({
      key: "sdr-bot",
      name: "SDR Bot",
      color: 1,
      active: true,
      source: "dashboard",
    });
    expect(responseWebhookSecret).toBeUndefined();
    expect(await list.execute("a")).toHaveLength(1);
    expect(await list.execute("b")).toHaveLength(0);
  });

  it("numbers the key when another agent has it", async () => {
    const { create } = setupAgents();
    await create.execute(freshAgent);
    const second = await create.execute(freshAgent);
    const third = await create.execute(freshAgent);

    expect(second.agent.key).toBe("sdr-bot-2");
    expect(third.agent.key).toBe("sdr-bot-3");
  });

  it("returns the webhook secret once and stores it sealed", async () => {
    const { create, agents, cipher } = setupAgents();
    const { agent, responseWebhookSecret } = await create.execute({
      ...freshAgent,
      responseWebhookUrl: "https://bot.example.com/hook",
    });

    expect(responseWebhookSecret).toMatch(/^[0-9a-f]{64}$/);
    const sealed = (await agents.findWebhookDestination("a", agent.id))
      ?.sealedSecret;
    expect(sealed).not.toBe(responseWebhookSecret);
    expect(cipher.open(`agent-webhook:${agent.id}`, sealed ?? "")).toBe(
      responseWebhookSecret,
    );
  });

  it("refuses `direct` on an action that always needs an approval", async () => {
    const { create, list } = setupAgents();

    await expect(
      create.execute({ ...freshAgent, policy: { delete_contacts: "direct" } }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ErrorCodes.AGENT_POLICY_DIRECT_NOT_ALLOWED,
    });
    expect(await list.execute("a")).toHaveLength(0);
  });

  it("refuses a name that gives no key, and an account at its limit", async () => {
    const { create, agents } = setupAgents();
    await expect(
      create.execute({ ...freshAgent, name: "!!!" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_KEY_INVALID });

    for (let n = 0; n < MAX_AGENTS_PER_ACCOUNT; n += 1) {
      agents.seed({ accountId: "a" });
    }
    await expect(create.execute(freshAgent)).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.AGENT_LIMIT_REACHED,
    });
  });
});
