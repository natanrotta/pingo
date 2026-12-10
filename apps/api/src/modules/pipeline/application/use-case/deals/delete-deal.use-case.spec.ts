import { userOrigin } from "@modules/ai-actions/domain/value-object/actor";
import { fakeCrmEventRecorder } from "@modules/pipeline/test/fake-crm-event-recorder";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { DeleteDealUseCase } from "./delete-deal.use-case";

const origin = userOrigin("u-1");

describe("DeleteDealUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const recorder = fakeCrmEventRecorder();
    const sut = new DeleteDealUseCase(
      world.deals,
      world.pipelines,
      world.stages,
      recorder.history,
    );
    const deal = (await world.deals.create("a", {
      pipelineId: world.pipelineId,
      stageId: world.base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    return { ...world, recorder, sut, deal };
  };

  it("takes the deal out of the origin, and is 404 for another account", async () => {
    const { sut, deals, deal, recorder } = await setup();
    await expect(
      sut.execute({ accountId: "b", id: deal.id, origin }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    expect(recorder.jobs()).toEqual([]);
    await sut.execute({ accountId: "a", id: deal.id, origin });
    expect(deals.rows.size).toBe(0);
    expect(deals.contacts.has("c1")).toBe(true);
  });

  it("ends the history with where the deal was, by name", async () => {
    const { sut, deal, base, recorder } = await setup();
    await sut.execute({ accountId: "a", id: deal.id, origin });
    expect(recorder.jobs()).toEqual([
      expect.objectContaining({
        accountId: "a",
        dealId: deal.id,
        contactId: "c1",
        type: "removed",
        actorUserId: "u-1",
        actorAgentId: null,
        source: "dashboard",
        payload: { pipelineName: "Inbound", stageName: base.name },
      }),
    ]);
  });
});
