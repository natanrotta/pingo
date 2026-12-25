import {
  ACCOUNT,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";

const setup = async () => {
  const base = setupActions();
  const { actionId } = await base.handoff.execute(agentHandoff());
  const who = { accountId: ACCOUNT, userId: "user-1", actionId };
  return { ...base, who };
};

describe("ReturnHandoffUseCase", () => {
  it("closes the handoff and leaves the chat with the agent", async () => {
    const { actions, returnHandoff, who, work, handoff } = await setup();
    const detail = await returnHandoff.execute(who);

    expect(detail).toMatchObject({
      status: "handoff_closed",
      decidedBy: { id: "user-1" },
    });
    expect(detail.events.at(-1)).toMatchObject({
      type: "closed",
      by: { id: "user-1" },
    });
    expect(work.chats.get("chat-1")).toEqual({
      type: "agent",
      agentId: "agent-1",
    });
    expect(work.assignments).toEqual([]);
    expect(actions.logged.at(-1)).toMatchObject({
      type: "handoff.closed",
      payload: { title: "Repasse do chat" },
      origin: { actor: { type: "user", userId: "user-1" } },
    });
    // It may be passed on again.
    expect((await handoff.execute(agentHandoff())).duplicate).toBe(false);
  });

  it("not to an agent that is off: the customer would wait for nobody", async () => {
    const { actions, agents, returnHandoff, who } = await setup();
    await agents.update(ACCOUNT, "agent-1", { active: false });
    await expect(returnHandoff.execute(who)).rejects.toMatchObject({
      code: ErrorCodes.AGENT_INACTIVE,
    });
    expect(actions.rows[0]?.status).toBe("handoff_open");
  });

  it("only one that nobody took, of the account", async () => {
    const { returnHandoff, assume, who } = await setup();
    await expect(
      returnHandoff.execute({ ...who, accountId: "other" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_FOUND });
    await assume.execute(who);
    await expect(returnHandoff.execute(who)).rejects.toMatchObject({
      code: ErrorCodes.AI_ACTION_NOT_PENDING,
    });
  });
});
