import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { RequireDealOfAgentUseCase } from "./require-deal-of-agent.use-case";

describe("RequireDealOfAgentUseCase", () => {
  const setup = async () => {
    const { deals, pipelineId, base } = await boardWorld();
    deals.users.set("u-1", { accountId: "a", name: "Ana" });
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    const sut = new RequireDealOfAgentUseCase(deals);
    const check = (accountId = "a") =>
      sut.execute({ accountId, dealId: deal.id, agentId: "ag-1" });
    return { deals, deal, check };
  };

  it("lets the agent write in its own deal", async () => {
    const { deals, deal, check } = await setup();
    await deals.assign("a", deal.id, { type: "agent", agentId: "ag-1" });
    await expect(check()).resolves.toBeUndefined();
  });

  it("refuses one with nobody, saying how to take it, and takes nothing", async () => {
    const { deals, deal, check } = await setup();
    await expect(check()).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
      statusCode: 403,
      message: expect.stringContaining("deals_claim"),
    });
    expect((await deals.findById("a", deal.id))?.assignee).toBeNull();
  });

  it("refuses one with another agent or with a member", async () => {
    const { deals, deal, check } = await setup();
    for (const target of [
      { type: "agent" as const, agentId: "ag-2" },
      { type: "user" as const, userId: "u-1" },
    ]) {
      await deals.assign("a", deal.id, target);
      await expect(check()).rejects.toMatchObject({
        code: ErrorCodes.AGENT_NOT_ASSIGNEE,
        message: "This deal is with someone else",
      });
    }
  });

  it("is 404 for another account's deal", async () => {
    const { check } = await setup();
    await expect(check("b")).rejects.toMatchObject({
      code: ErrorCodes.DEAL_NOT_FOUND,
    });
  });
});
