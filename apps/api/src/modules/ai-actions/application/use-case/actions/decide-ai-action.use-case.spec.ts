import type { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import type { ActionDescription } from "@modules/ai-actions/domain/value-object/action-description";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";
import { mockLoggerProvider } from "@test/mocks";
import { DecideAiActionUseCase } from "./decide-ai-action.use-case";

const setup = async (
  describe: () => Promise<ActionDescription> = async () => ({
    title: "Mover negócio",
    chatId: "chat-1",
    dealId: "deal-1",
  }),
) => {
  const base = setupActions();
  const notify = vi.fn(async () => undefined);
  const runApproved = vi.fn(async () => ({ moved: true }) as unknown);
  const decide = new DecideAiActionUseCase(
    base.actions,
    base.work,
    { runApproved },
    mockLoggerProvider(),
    { notify } as unknown as ActionDecidedNotifier,
    base.notices,
    base.agents,
  );
  const asked = await base.run.execute(
    agentCall({
      agent: makeAgent({ policy: { move_deal: "approval" } }),
      kind: "move_deal",
      args: { deal_id: "deal-1", stage_id: "stage-2" },
      describe,
    }),
  );
  const who = {
    accountId: ACCOUNT,
    userId: "user-1",
    actionId: asked.actionId,
  };
  return { ...base, decide, runApproved, notify, who };
};

describe("DecideAiActionUseCase", () => {
  it("a yes days later fails when the agent was turned off or the chat is someone else's", async () => {
    const off = await setup();
    await off.agents.update(ACCOUNT, "agent-1", { active: false });
    const first = await off.decide.execute({
      ...off.who,
      decision: "approved",
    });
    expect(first.status).toBe("failed");
    expect(off.runApproved).not.toHaveBeenCalled();

    const taken = await setup();
    taken.work.chats.set("chat-1", { type: "user", userId: "user-1" });
    const second = await taken.decide.execute({
      ...taken.who,
      decision: "approved",
    });
    expect(second.status).toBe("failed");
    expect(taken.runApproved).not.toHaveBeenCalled();
  });

  it("refuses an approval if the current policy blocks it before claiming resources", async () => {
    const { agents, work, decide, runApproved, who } = await setup();
    await agents.update(ACCOUNT, "agent-1", {
      policy: { move_deal: "blocked" },
    });
    const chat = vi.spyOn(work, "claimChat");
    const deal = vi.spyOn(work, "claimDeal");
    const result = await decide.execute({ ...who, decision: "approved" });
    expect(result.status).toBe("failed");
    expect(runApproved).not.toHaveBeenCalled();
    expect(chat).not.toHaveBeenCalled();
    expect(deal).not.toHaveBeenCalled();
  });

  it("a yes runs exactly what was asked, as the agent", async () => {
    const { actions, decide, runApproved, who, work } = await setup();
    const detail = await decide.execute({ ...who, decision: "approved" });

    expect(runApproved).toHaveBeenCalledWith({
      accountId: ACCOUNT,
      agentId: "agent-1",
      kind: "move_deal",
      args: { deal_id: "deal-1", stage_id: "stage-2" },
      origin: {
        actor: { type: "agent", agentId: "agent-1" },
        source: "mcp",
        aiActionId: who.actionId,
      },
    });
    expect(detail).toMatchObject({
      status: "approved",
      decidedVia: "dashboard",
      decidedBy: { id: "user-1" },
    });
    expect(detail.events.map((event) => event.type)).toEqual([
      "requested",
      "decided",
      "executed",
    ]);
    expect(actions.logged.map(({ type }) => type)).toEqual([
      "action.requested",
      "action.decided",
    ]);
    // It stays with the agent.
    expect(work.deals.get("deal-1")).toEqual({
      type: "agent",
      agentId: "agent-1",
    });
  });

  it("a yes whose run fails ends as failed, without throwing", async () => {
    const { actions, decide, runApproved, who } = await setup();
    runApproved.mockRejectedValue(new Error("Stage not found"));
    const detail = await decide.execute({
      ...who,
      decision: "approved",
      via: "whatsapp",
    });

    expect(detail).toMatchObject({
      status: "failed",
      error: "Stage not found",
      decidedVia: "whatsapp",
    });
    expect(detail.events.at(-1)).toMatchObject({ type: "failed" });
    expect(actions.logged.at(-1)).toMatchObject({
      dealId: "deal-1",
      type: "action.failed",
    });
  });

  it("a no runs nothing and gives the chat and the deal to the user", async () => {
    const { actions, decide, runApproved, who, work } = await setup();
    const detail = await decide.execute({
      ...who,
      decision: "refused",
      via: "whatsapp",
    });

    expect(runApproved).not.toHaveBeenCalled();
    expect(detail.status).toBe("refused");
    const user = { type: "user", userId: "user-1" };
    expect(work.chats.get("chat-1")).toEqual(user);
    expect(work.deals.get("deal-1")).toEqual(user);
    expect(actions.logged.at(-1)).toMatchObject({
      type: "action.decided",
      origin: { actor: user, source: "whatsapp" },
      payload: { outcome: "refused", via: "whatsapp" },
    });
    // Whoever got the work got it by that same answer.
    expect(work.assignments.map(({ origin }) => origin)).toEqual([
      { actor: user, source: "whatsapp", aiActionId: detail.id },
      { actor: user, source: "whatsapp", aiActionId: detail.id },
    ]);
  });

  it("a no about no chat and no deal only refuses", async () => {
    const { decide, who, work } = await setup(async () => ({
      title: "Criar tag",
    }));
    const detail = await decide.execute({ ...who, decision: "refused" });

    expect(detail.status).toBe("refused");
    expect(work.assignments).toHaveLength(0);
  });

  it("the first answer wins", async () => {
    const { decide, runApproved, who } = await setup();
    await decide.execute({ ...who, decision: "refused" });

    await expect(
      decide.execute({ ...who, decision: "approved" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_PENDING });
    expect(runApproved).not.toHaveBeenCalled();
  });

  it("answers not found for another account", async () => {
    const { decide, who } = await setup();

    await expect(
      decide.execute({ ...who, accountId: "other", decision: "approved" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_FOUND });
  });

  it("asks for the webhook of every answer, after the action ran", async () => {
    const { decide, runApproved, notify, who } = await setup();
    runApproved.mockImplementationOnce(async () => {
      expect(notify).not.toHaveBeenCalled();
      return null;
    });
    await decide.execute({ ...who, decision: "approved" });

    expect(notify).toHaveBeenCalledExactlyOnceWith(ACCOUNT, who.actionId);
  });

  it("asks for the WhatsApp notice only when the approved action failed", async () => {
    const { decide, runApproved, noticed, who } = await setup();
    noticed.mockClear();
    runApproved.mockRejectedValueOnce(new Error("the stage is gone"));
    await decide.execute({ ...who, decision: "approved" });
    expect(noticed).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      who.actionId,
      "failure",
    );

    const fine = await setup();
    fine.noticed.mockClear();
    await fine.decide.execute({ ...fine.who, decision: "approved" });
    expect(fine.noticed).not.toHaveBeenCalled();
  });

  it("records an answer given by WhatsApp as such", async () => {
    const { decide, actions, who } = await setup();
    await decide.execute({ ...who, decision: "refused", via: "whatsapp" });
    expect(actions.rows[0]).toMatchObject({
      status: "refused",
      decidedVia: "whatsapp",
      decidedBy: { id: "user-1" },
    });
  });
});
