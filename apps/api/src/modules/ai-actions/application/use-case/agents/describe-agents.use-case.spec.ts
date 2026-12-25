import { AI_ACTION_KINDS } from "@pingo/shared-types";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { DescribeAgentsUseCase } from "./describe-agents.use-case";

describe("DescribeAgentsUseCase", () => {
  const agents = new InMemoryAgentsRepository();
  agents.seed({
    accountId: "a",
    key: "sdr-bot",
    name: "SDR Bot",
    policy: { send_campaign: "blocked" },
    hears: { "deal.assigned": true },
    responseWebhookUrl: "https://bot.example.com/hook",
  });
  agents.seed({ accountId: "b", key: "other" });
  const sut = new DescribeAgentsUseCase(agents);

  it("lists the account's agents with the mode and the tools of every action", async () => {
    const [agent, ...rest] = await sut.execute("a");

    expect(rest).toHaveLength(0);
    expect(agent).toMatchObject({
      key: "sdr-bot",
      name: "SDR Bot",
      active: true,
      hasResponseWebhook: true,
      hears: expect.arrayContaining([
        "action.decided",
        "deal.assigned",
        "scheduled_message.failed",
        "scheduled_message.canceled",
      ]),
    });
    expect(agent?.hears).toHaveLength(4);
    expect(agent?.actions).toHaveLength(AI_ACTION_KINDS.length);
    expect(
      agent?.actions.find(({ action }) => action === "send_campaign"),
    ).toEqual({
      action: "send_campaign",
      group: "email",
      mode: "blocked",
      tools: ["email_campaigns_start", "email_campaigns_schedule"],
    });
    expect(JSON.stringify(agent)).not.toContain("bot.example.com");
  });

  it("finds one by its key, only in the account", async () => {
    expect((await sut.one("a", "sdr-bot")).name).toBe("SDR Bot");
    await expect(sut.one("a", "other")).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.AGENT_NOT_FOUND,
    });
  });
});
