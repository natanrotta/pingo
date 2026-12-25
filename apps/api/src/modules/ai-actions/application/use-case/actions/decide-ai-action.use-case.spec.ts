import type { ActionDescription } from "@modules/ai-actions/domain/value-object/action-description";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";

const USER = { type: "user", userId: "user-1" };
const AGENT = { type: "agent", agentId: "agent-1" };

const setup = async (
  describe: () => Promise<ActionDescription> = async () => ({
    title: "Mover negócio",
    chatId: "chat-1",
    dealId: "deal-1",
  }),
) => {
  const base = setupActions();
  const { actionId } = await base.run.execute(
    agentCall({
      agent: makeAgent({ policy: { move_deal: "approval" } }),
      kind: "move_deal",
      args: { deal_id: "deal-1", stage_id: "stage-2" },
      describe,
    }),
  );
  const who = { accountId: ACCOUNT, userId: "user-1", actionId };
  return { ...base, who, row: base.actions.rows[0]! };
};

describe("DecideAiActionUseCase", () => {
  it("a yes is saved and asked to run, and tells the agent nothing yet", async () => {
    const { actions, decide, asked, told, runApproved, who, work } =
      await setup();
    const detail = await decide.execute({ ...who, decision: "approved" });

    expect(detail).toMatchObject({
      status: "approved",
      decidedVia: "dashboard",
      decidedBy: { id: "user-1" },
      expiresAt: null,
    });
    expect(asked).toHaveBeenCalledExactlyOnceWith({
      accountId: ACCOUNT,
      id: who.actionId,
    });
    expect(runApproved).not.toHaveBeenCalled();
    expect(told).not.toHaveBeenCalled();
    expect(detail.events.map(({ type }) => type)).toEqual([
      "requested",
      "decided",
    ]);
    expect(detail.events.at(-1)?.by).toMatchObject({ id: "user-1" });
    expect(actions.logged.map(({ type }) => type)).toEqual([
      "action.requested",
      "action.decided",
    ]);
    // It stays with the agent.
    expect(work.deals.get("deal-1")).toEqual(AGENT);
  });

  it("a yes is only an ADMIN's to give, and a no is anybody's", async () => {
    const { actions, decide, asked, who } = await setup();
    actions.admins = ["boss"];
    await expect(
      decide.execute({ ...who, decision: "approved" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_PENDING });
    expect(asked).not.toHaveBeenCalled();
    expect((await decide.execute({ ...who, decision: "refused" })).status).toBe(
      "refused",
    );
  });

  it("a no runs nothing, gives the chat and the deal to the user and tells the agent", async () => {
    const { actions, decide, asked, told, who, work } = await setup();
    const detail = await decide.execute({
      ...who,
      decision: "refused",
      via: "whatsapp",
    });

    expect(asked).not.toHaveBeenCalled();
    expect(told).toHaveBeenCalledExactlyOnceWith(ACCOUNT, who.actionId);
    expect(detail).toMatchObject({
      status: "refused",
      decidedVia: "whatsapp",
      decisionReason: null,
    });
    expect(work.chats.get("chat-1")).toEqual(USER);
    expect(work.deals.get("deal-1")).toEqual(USER);
    expect(actions.logged.at(-1)).toMatchObject({
      type: "action.decided",
      origin: { actor: USER, source: "whatsapp" },
      payload: { outcome: "refused", via: "whatsapp" },
    });
    // Whoever got the work got it by that same answer.
    expect(work.assignments.map(({ origin }) => origin)).toEqual([
      { actor: USER, source: "whatsapp", aiActionId: detail.id },
      { actor: USER, source: "whatsapp", aiActionId: detail.id },
    ]);
  });

  it("a no that asks for a change leaves the work with the agent, which may ask again", async () => {
    const { actions, decide, run, told, who, work } = await setup();
    const detail = await decide.execute({
      ...who,
      decision: "refused",
      adjustReason: "Ofereça 10%, não 20%",
    });

    expect(detail).toMatchObject({
      status: "refused",
      decisionReason: "Ofereça 10%, não 20%",
    });
    expect(work.assignments).toEqual([]);
    expect(told).toHaveBeenCalledExactlyOnceWith(ACCOUNT, who.actionId);
    expect(actions.logged.at(-1)?.payload).toEqual({
      kind: "move_deal",
      outcome: "refused",
      via: "dashboard",
      adjust: true,
    });

    const again = await run.execute(
      agentCall({
        agent: makeAgent({ policy: { move_deal: "approval" } }),
        kind: "move_deal",
        args: { deal_id: "deal-1", stage_id: "stage-2" },
        describe: async () => ({ title: "Mover negócio", dealId: "deal-1" }),
      }),
    );
    expect(again.actionId).not.toBe(who.actionId);
    expect(actions.rows).toHaveLength(2);
  });

  it("a yes with a reason is still a yes", async () => {
    const { decide, who } = await setup();
    const detail = await decide.execute({
      ...who,
      decision: "approved",
      adjustReason: "x",
    });
    expect(detail).toMatchObject({ status: "approved", decisionReason: null });
  });

  it("a no about no chat and no deal only refuses", async () => {
    const { decide, who, work } = await setup(async () => ({
      title: "Criar tag",
    }));
    const detail = await decide.execute({ ...who, decision: "refused" });

    expect(detail.status).toBe("refused");
    expect(work.assignments).toHaveLength(0);
  });

  it("the no stands when the work cannot be given to the user", async () => {
    const { decide, told, who, work } = await setup();
    vi.spyOn(work, "assignChat").mockRejectedValue(new Error("gone"));
    const detail = await decide.execute({ ...who, decision: "refused" });
    expect(detail.status).toBe("refused");
    expect(told).toHaveBeenCalledOnce();
  });

  it("the first answer wins", async () => {
    const { decide, asked, who } = await setup();
    await decide.execute({ ...who, decision: "refused" });

    await expect(
      decide.execute({ ...who, decision: "approved" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_PENDING });
    expect(asked).not.toHaveBeenCalled();
  });

  it("nobody answers one whose time is over, swept already or not", async () => {
    const { actions, decide, who, row } = await setup();
    row.expiresAt = new Date(0);
    const expired = { code: ErrorCodes.AI_ACTION_EXPIRED };
    await expect(
      decide.execute({ ...who, decision: "approved" }),
    ).rejects.toMatchObject(expired);

    await actions.transition(ACCOUNT, who.actionId, ["pending"], {
      status: "expired",
    });
    await expect(
      decide.execute({ ...who, decision: "refused" }),
    ).rejects.toMatchObject(expired);
  });

  it("answers not found for another account", async () => {
    const { decide, who } = await setup();

    await expect(
      decide.execute({ ...who, accountId: "other", decision: "approved" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_FOUND });
  });
});
