import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetPipelineBoardUseCase } from "./get-pipeline-board.use-case";

describe("GetPipelineBoardUseCase", () => {
  it("counts the deals that match per stage, every stage in board order, and per status", async () => {
    const { stages, deals, pipelineId, base, done } = await boardWorld();
    const sut = new GetPipelineBoardUseCase(stages, deals);
    deals.addContact({ id: "c2", name: "Bruno" });
    await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    });
    await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c2",
      tagIds: [],
      close: { status: "WON", lostReason: null },
    });

    expect(
      await sut.execute({ accountId: "a", id: pipelineId, filter: {} }),
    ).toEqual({
      stages: [
        { stageId: base.id, count: 1 },
        { stageId: done.id, count: 1 },
      ],
      total: 2,
      open: 1,
      won: 1,
      lost: 0,
    });
    const searched = await sut.execute({
      accountId: "a",
      id: pipelineId,
      filter: { search: "bru" },
    });
    expect(searched).toMatchObject({ total: 1, open: 0, won: 1 });
    expect(searched.stages[0]).toEqual({ stageId: base.id, count: 0 });
  });

  it("is 404 for another account's origin", async () => {
    const { stages, deals, pipelineId } = await boardWorld();
    const sut = new GetPipelineBoardUseCase(stages, deals);
    await expect(
      sut.execute({ accountId: "b", id: pipelineId, filter: {} }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
  });
});
