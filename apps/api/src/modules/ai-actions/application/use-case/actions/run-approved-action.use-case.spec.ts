import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";

const setup = async () => {
  const base = setupActions();
  const { actionId: id } = await base.run.execute(
    agentCall({
      agent: makeAgent({ policy: { move_deal: "approval" } }),
      kind: "move_deal",
      args: { deal_id: "deal-1", stage_id: "stage-2" },
      describe: async () => ({
        title: "Mover negócio",
        chatId: "chat-1",
        dealId: "deal-1",
      }),
    }),
  );
  await base.decide.execute({
    accountId: ACCOUNT,
    userId: "user-1",
    actionId: id,
    decision: "approved",
  });
  base.noticed.mockClear();
  const go = () => base.execute.execute({ accountId: ACCOUNT, id });
  return { ...base, id, go, row: base.actions.rows[0]! };
};

describe("RunApprovedActionUseCase", () => {
  it("runs exactly what was asked, as the agent, and tells it", async () => {
    const { actions, go, id, row, runApproved, told, noticed } = await setup();
    runApproved.mockImplementationOnce(async () => {
      expect(row.status).toBe("executing");
      expect(told).not.toHaveBeenCalled();
      return { moved: true };
    });
    await go();

    expect(runApproved).toHaveBeenCalledExactlyOnceWith({
      accountId: ACCOUNT,
      agentId: "agent-1",
      kind: "move_deal",
      args: { deal_id: "deal-1", stage_id: "stage-2" },
      origin: {
        actor: { type: "agent", agentId: "agent-1" },
        source: "mcp",
        aiActionId: id,
      },
      requestedAt: row.createdAt,
    });
    expect(row).toMatchObject({ status: "executed", result: { moved: true } });
    expect(actions.events.get(id)?.map(({ type }) => type)).toEqual([
      "requested",
      "decided",
      "executed",
    ]);
    expect(told).toHaveBeenCalledExactlyOnceWith(ACCOUNT, id);
    expect(noticed).not.toHaveBeenCalled();
  });

  it("one that fails ends as failed, and tells the user and the agent", async () => {
    const { actions, go, id, row, runApproved, told, noticed } = await setup();
    runApproved.mockRejectedValue(new Error("Stage not found"));
    await go();

    expect(row).toMatchObject({ status: "failed", error: "Stage not found" });
    expect(actions.events.get(id)?.at(-1)).toMatchObject({ type: "failed" });
    expect(actions.logged.at(-1)).toMatchObject({
      dealId: "deal-1",
      type: "action.failed",
    });
    expect(noticed).toHaveBeenCalledExactlyOnceWith(ACCOUNT, id, "failure");
    expect(told).toHaveBeenCalledOnce();
  });

  it("fails when, since then, the agent was turned off or the chat became someone else's", async () => {
    const off = await setup();
    await off.agents.update(ACCOUNT, "agent-1", { active: false });
    await off.go();
    expect(off.row.status).toBe("failed");
    expect(off.runApproved).not.toHaveBeenCalled();

    const taken = await setup();
    taken.work.chats.set("chat-1", { type: "user", userId: "user-1" });
    await taken.go();
    expect(taken.row.status).toBe("failed");
    expect(taken.runApproved).not.toHaveBeenCalled();
  });

  it("fails, claiming nothing, when the policy blocks it now", async () => {
    const { agents, work, go, row, runApproved } = await setup();
    await agents.update(ACCOUNT, "agent-1", {
      policy: { move_deal: "blocked" },
    });
    const chat = vi.spyOn(work, "claimChat");
    const deal = vi.spyOn(work, "requireDeal");
    await go();
    expect(row.status).toBe("failed");
    expect(runApproved).not.toHaveBeenCalled();
    expect(chat).not.toHaveBeenCalled();
    expect(deal).not.toHaveBeenCalled();
  });

  it("starts once, however many jobs ask for it", async () => {
    const { go, row, runApproved, told } = await setup();
    await Promise.all([go(), go()]);
    await go();
    expect(runApproved).toHaveBeenCalledOnce();
    expect(told).toHaveBeenCalledOnce();

    // The process that started it is gone: nobody starts it over.
    row.status = "executing";
    await go();
    expect(runApproved).toHaveBeenCalledOnce();
    expect(row.status).toBe("executing");
  });

  it("never runs what the version before the queue approved: it ran then", async () => {
    const { go, row, runApproved } = await setup();
    row.runAt = null;
    await go();
    expect(runApproved).not.toHaveBeenCalled();
    expect(row.status).toBe("approved");
  });

  it("one that took too long still says how it went", async () => {
    const { go, row, runApproved, told } = await setup();
    runApproved.mockImplementationOnce(async () => {
      row.status = "unconfirmed";
      return null;
    });
    await go();
    expect(row.status).toBe("executed");
    expect(told).toHaveBeenCalledOnce();
  });

  it("a late end never settles a run asked for after it", async () => {
    const { go, row, runApproved, told, noticed } = await setup();
    runApproved.mockImplementationOnce(async () => {
      // Taken as lost, and somebody asked for it again.
      Object.assign(row, { status: "executing", runAt: new Date(0) });
      throw new Error("late");
    });
    await go();
    expect(row.status).toBe("executing");
    expect(told).not.toHaveBeenCalled();
    expect(noticed).not.toHaveBeenCalled();
  });
});
