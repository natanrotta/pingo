import type { ApiAccess } from "@modules/account/domain/entity/api-token.entity";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { mockLoggerProvider } from "@test/mocks";
import { ResolveAgentUseCase } from "./resolve-agent.use-case";

const all: ApiAccess = {
  tokenId: "t",
  accountId: "a",
  agentAccess: "all",
  agentIds: [],
};

const setup = () => {
  const agents = new InMemoryAgentsRepository();
  return { agents, sut: new ResolveAgentUseCase(agents, mockLoggerProvider()) };
};

describe("ResolveAgentUseCase", () => {
  it("creates an unknown agent for a token that reaches every agent", async () => {
    const { agents, sut } = setup();

    const agent = await sut.execute(all, "sdr-bot");

    expect(agent.toJSON()).toMatchObject({
      key: "sdr-bot",
      name: "Sdr Bot",
      source: "mcp",
      active: true,
    });
    expect((await sut.execute(all, "sdr-bot")).id).toBe(agent.id);
    expect(await agents.count("a")).toBe(1);
  });

  it("refuses a selected token on another agent, and never creates with it", async () => {
    const { agents, sut } = setup();
    const mine = agents.seed({ accountId: "a", key: "mine" });
    agents.seed({ accountId: "a", key: "other" });
    const selected: ApiAccess = {
      ...all,
      agentAccess: "selected",
      agentIds: [mine.id],
    };

    expect((await sut.execute(selected, "mine")).id).toBe(mine.id);
    for (const key of ["other", "brand-new"]) {
      await expect(sut.execute(selected, key)).rejects.toMatchObject({
        statusCode: 403,
        code: ErrorCodes.AGENT_NOT_ALLOWED,
      });
    }
    expect(await agents.count("a")).toBe(2);
  });

  it("refuses an agent that is turned off", async () => {
    const { agents, sut } = setup();
    agents.seed({ accountId: "a", key: "off", active: false });

    await expect(sut.execute(all, "off")).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.AGENT_INACTIVE,
    });
  });

  it("does not see another account's agent: it creates its own", async () => {
    const { agents, sut } = setup();
    const theirs = agents.seed({ accountId: "b", key: "sdr-bot" });

    const agent = await sut.execute(all, "sdr-bot");

    expect(agent.id).not.toBe(theirs.id);
    expect(agent.accountId).toBe("a");
  });

  it("refuses an invalid key before touching the database", async () => {
    const { agents, sut } = setup();

    await expect(sut.execute(all, "SDR Bot")).rejects.toMatchObject({
      statusCode: 400,
      code: ErrorCodes.AGENT_KEY_INVALID,
    });
    expect(await agents.count("a")).toBe(0);
  });
});
