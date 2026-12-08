import {
  freshAgent,
  setupAgents,
} from "@modules/ai-actions/test/agents-harness";

describe("ListAgentsUseCase", () => {
  it("lists what it did, what waits and what it has", async () => {
    const { create, list, actions, work } = setupAgents();
    const { agent } = await create.execute(freshAgent);
    const row = {
      accountId: "a",
      agentId: agent.id,
      tokenId: null,
      kind: "send_message" as const,
      title: "t",
      args: {},
      code: "AAAA",
    };
    await actions.create({ ...row, mode: "direct", status: "executed" });
    await actions.create({ ...row, mode: "approval", status: "pending" });
    work.chats.set("chat-1", { type: "agent", agentId: agent.id });

    expect((await list.execute("a"))[0]!.stats).toEqual({
      actions: 2,
      pending: 1,
      attending: 1,
    });
  });

  it("a new agent has done nothing, and another account sees none", async () => {
    const { create, list } = setupAgents();
    await create.execute(freshAgent);

    expect((await list.execute("a"))[0]!.stats).toEqual({
      actions: 0,
      pending: 0,
      attending: 0,
    });
    expect(await list.execute("b")).toEqual([]);
  });
});
