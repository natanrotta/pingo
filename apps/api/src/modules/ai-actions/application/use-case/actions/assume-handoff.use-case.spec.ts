import {
  ACCOUNT,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("AssumeHandoffUseCase", () => {
  it("Assumir gives the deal to the user and answers the handoff", async () => {
    const { handoff, assume, work, summary } = setupActions();
    const { actionId } = await handoff.execute(
      agentHandoff({
        description: { title: "Repasse do negócio", dealId: "deal-1" },
      }),
    );
    const detail = await assume.execute({
      accountId: ACCOUNT,
      userId: "user-1",
      actionId,
    });

    expect(work.deals.get("deal-1")).toEqual({
      type: "user",
      userId: "user-1",
    });
    expect(detail).toMatchObject({
      status: "handoff_assumed",
      decidedVia: "dashboard",
      decidedBy: { id: "user-1" },
    });
    expect(detail.events.map((event) => event.type)).toEqual([
      "requested",
      "assumed",
    ]);
    expect(work.dealEvents.map(({ event }) => event.type)).toEqual([
      "action_required",
      "action_resolved",
    ]);
    expect(await summary.execute(ACCOUNT)).toEqual({ pending: 0 });
  });

  it("Assumir refuses what does not wait any more or is of another account", async () => {
    const { handoff, assume } = setupActions();
    const { actionId } = await handoff.execute(agentHandoff());
    const who = { accountId: ACCOUNT, userId: "user-1", actionId };
    await assume.execute(who);

    await expect(assume.execute(who)).rejects.toMatchObject({
      code: ErrorCodes.AI_ACTION_NOT_PENDING,
    });
    await expect(
      assume.execute({ ...who, accountId: "other" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_FOUND });
  });
});
