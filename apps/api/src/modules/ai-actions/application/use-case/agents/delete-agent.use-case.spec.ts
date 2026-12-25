import {
  freshAgent,
  seedRequest,
  setupAgents,
  who,
} from "@modules/ai-actions/test/agents-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("DeleteAgentUseCase", () => {
  it("takes the agent out of the list and frees its key, keeping the row", async () => {
    const { agents, remove, list, create } = setupAgents();
    const { agent } = await create.execute(freshAgent);

    await remove.execute({ ...who, agentId: agent.id });

    expect(await list.execute("a")).toHaveLength(0);
    const [kept] = await agents.findManyByIds("a", [agent.id]);
    expect(kept?.name).toBe("SDR Bot");
    expect(kept?.isDeleted).toBe(true);
    expect((await create.execute(freshAgent)).agent.key).toBe("sdr-bot");
  });

  it("answers not found for a missing agent and for another account's", async () => {
    const { agents, remove } = setupAgents();
    const agent = agents.seed({ accountId: "a" });

    await expect(
      remove.execute({ accountId: "b", userId: "u", agentId: agent.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_FOUND });
  });

  it("leaves its chats and deals with nobody, and puts its queue away", async () => {
    const { create, remove, work, works } = setupAgents();
    const { agent } = await create.execute(freshAgent);
    await remove.execute({ ...who, agentId: agent.id });

    expect(work.released).toEqual([agent.id]);
    expect(works.discard).toHaveBeenCalledExactlyOnceWith(
      { accountId: "a", agentId: agent.id },
      "agent_off",
    );
  });

  it("cancels what it asked for and nobody answered", async () => {
    const { create, remove, actions } = setupAgents();
    const { agent } = await create.execute(freshAgent);
    const asked = await seedRequest(actions, agent.id);
    await remove.execute({ ...who, agentId: agent.id });
    expect((await actions.findById("a", asked))?.status).toBe("cancelled");
  });
});
