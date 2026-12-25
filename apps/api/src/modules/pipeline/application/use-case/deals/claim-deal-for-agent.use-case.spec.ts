import { agentOrigin } from "@modules/activity/domain/value-object/actor";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { ClaimDealForAgentUseCase } from "./claim-deal-for-agent.use-case";

const setup = async () => {
  const world = await boardWorld();
  const { deals, pipelineId, base } = world;
  deals.agents.set("ag-1", { accountId: "a", name: "SDR", color: 4 });
  deals.agents.set("ag-2", { accountId: "a", name: "Closer", color: 1 });
  deals.users.set("u-1", { accountId: "a", name: "Ana" });
  const deal = (await deals.create("a", {
    pipelineId,
    stageId: base.id,
    contactId: "c1",
    tagIds: [],
  }))!;
  const recorder = fakeDealHistory();
  const sut = new ClaimDealForAgentUseCase(deals, recorder.history);
  const claim = (agentId: string, accountId = "a") =>
    sut.execute({
      accountId,
      dealId: deal.id,
      agentId,
      origin: agentOrigin(agentId),
    });
  return { ...world, deal, recorder, claim };
};

describe("ClaimDealForAgentUseCase", () => {
  it("gives a deal with nobody to the agent, and records it as assigned by the agent through MCP", async () => {
    const { claim, deals, deal, recorder } = await setup();
    expect(await claim("ag-1")).toEqual({ claimed: true });
    const sdr = { type: "agent", id: "ag-1", name: "SDR", color: 4 };
    expect((await deals.findById("a", deal.id))?.assignee).toEqual(sdr);
    expect(recorder.events).toEqual([
      expect.objectContaining({
        accountId: "a",
        dealId: deal.id,
        contactId: "c1",
        type: "deal.assigned",
        origin: agentOrigin("ag-1"),
        payload: { to: sdr, from: null, taken: true },
      }),
    ]);
  });

  it("lets the agent go on with its own deal, with no new event", async () => {
    const { claim, recorder } = await setup();
    await claim("ag-1");
    expect(await claim("ag-1")).toEqual({ claimed: false });
    expect(recorder.events).toHaveLength(1);
  });

  it("refuses a deal that is with another agent or with the user, changing nothing", async () => {
    const { claim, deals, deal, recorder } = await setup();
    await claim("ag-1");
    await expect(claim("ag-2")).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
      statusCode: 403,
    });
    await deals.assign("a", deal.id, { type: "user", userId: "u-1" });
    await expect(claim("ag-1")).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
    });
    expect((await deals.findById("a", deal.id))?.assignee).toMatchObject({
      type: "user",
    });
    expect(recorder.events).toHaveLength(1);
  });

  it("is 404 for another account's deal", async () => {
    const { claim, recorder } = await setup();
    await expect(claim("ag-1", "b")).rejects.toMatchObject({
      code: ErrorCodes.DEAL_NOT_FOUND,
    });
    expect(recorder.events).toEqual([]);
  });
});
