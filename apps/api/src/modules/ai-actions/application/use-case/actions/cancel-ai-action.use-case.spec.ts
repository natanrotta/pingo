import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  ACCOUNT,
  agentCall,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";

const setup = async () => {
  const base = setupActions();
  const { actionId } = await base.run.execute(
    agentCall({
      agent: makeAgent({ policy: { send_message: "approval" } }),
    }),
  );
  const who = { accountId: ACCOUNT, agentId: "agent-1", actionId };
  return { ...base, who };
};
const byAgent = { actor: { type: "agent", agentId: "agent-1" } };

describe("CancelAiActionUseCase", () => {
  it("the agent gives its request up, and nothing comes to its queue", async () => {
    const { actions, cancel, decide, told, who } = await setup();
    const detail = await cancel.execute(who);
    expect(detail).toMatchObject({ status: "cancelled", decidedBy: null });
    expect(detail.events.at(-1)).toMatchObject({ type: "cancelled", by: null });
    expect(actions.logged.at(-1)).toMatchObject({
      type: "action.decided",
      payload: { outcome: "cancelled", via: null },
      origin: byAgent,
    });
    expect(told).not.toHaveBeenCalled();
    await expect(
      decide.execute({ ...who, userId: "user-1", decision: "approved" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_PENDING });
  });

  it("a handoff nobody took is closed, and the chat goes on with the agent", async () => {
    const { actions, cancel, handoff, who, work } = await setup();
    const { actionId } = await handoff.execute(agentHandoff());
    const detail = await cancel.execute({ ...who, actionId });
    expect(detail.status).toBe("handoff_closed");
    expect(actions.logged.at(-1)).toMatchObject({
      type: "handoff.closed",
      origin: byAgent,
    });
    expect(work.assignments).toEqual([]);
  });

  it("never one of another agent, of another account or that was answered", async () => {
    const { cancel, decide, who } = await setup();
    const notFound = { code: ErrorCodes.AI_ACTION_NOT_FOUND };
    await expect(
      cancel.execute({ ...who, agentId: "other" }),
    ).rejects.toMatchObject(notFound);
    await expect(
      cancel.execute({ ...who, accountId: "other" }),
    ).rejects.toMatchObject(notFound);
    await decide.execute({ ...who, userId: "user-1", decision: "approved" });
    await expect(cancel.execute(who)).rejects.toMatchObject({
      code: ErrorCodes.AI_ACTION_NOT_PENDING,
    });
  });
});
