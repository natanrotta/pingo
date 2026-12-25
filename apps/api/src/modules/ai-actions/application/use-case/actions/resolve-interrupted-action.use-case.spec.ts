import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  ACCOUNT,
  agentCall,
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
  const who = { accountId: ACCOUNT, userId: "user-1", actionId };
  await base.decide.execute({ ...who, decision: "approved" });
  const row = base.actions.rows[0]!;
  Object.assign(row, { status: "unconfirmed", runAt: new Date(0) });
  base.asked.mockClear();
  const answer = (which: "done" | "again", as = who) =>
    base.resolve.execute({ ...as, answer: which });
  return { ...base, who, row, answer };
};

describe("ResolveInterruptedActionUseCase", () => {
  it("one that was done is over, and the agent hears that it was", async () => {
    const { answer, asked, told, who } = await setup();
    const detail = await answer("done");
    expect(detail.status).toBe("executed");
    expect(detail.events.at(-1)).toMatchObject({
      type: "confirmed",
      by: { id: "user-1" },
    });
    expect(told).toHaveBeenCalledExactlyOnceWith(ACCOUNT, who.actionId);
    expect(asked).not.toHaveBeenCalled();
  });

  it("one to try again runs once more, of the same yes", async () => {
    const { actions, answer, asked, execute, runApproved, row, told, who } =
      await setup();
    const decidedInLog = () =>
      actions.logged.filter(({ type }) => type === "action.decided").length;
    expect((await answer("again")).status).toBe("approved");
    const run = { accountId: ACCOUNT, id: who.actionId };
    expect(asked).toHaveBeenCalledExactlyOnceWith(run);
    expect(told).not.toHaveBeenCalled();
    expect(decidedInLog()).toBe(1);

    await execute.execute(run);
    expect(runApproved).toHaveBeenCalledOnce();
    expect(row.status).toBe("executed");
  });

  it("is an ADMIN's to say, once, of an action of the account that stopped", async () => {
    const { actions, answer, who } = await setup();
    const notPending = { code: ErrorCodes.AI_ACTION_NOT_PENDING };
    await expect(
      answer("done", { ...who, accountId: "other" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_FOUND });
    actions.admins = ["boss"];
    await expect(answer("done")).rejects.toMatchObject(notPending);
    await expect(answer("again")).rejects.toMatchObject(notPending);
    actions.admins = null;
    await answer("done");
    await expect(answer("again")).rejects.toMatchObject(notPending);
  });
});
