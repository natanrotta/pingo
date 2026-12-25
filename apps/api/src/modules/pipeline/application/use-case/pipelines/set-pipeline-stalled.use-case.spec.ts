import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { SetPipelineStalledUseCase } from "./set-pipeline-stalled.use-case";

describe("SetPipelineStalledUseCase", () => {
  it("saves the days, and null stops telling", async () => {
    const { pipelines, pipelineId } = await boardWorld();
    const sut = new SetPipelineStalledUseCase(pipelines);
    const set = (days: number | null) =>
      sut.execute({ accountId: "a", id: pipelineId, days });
    expect(await set(5)).toMatchObject({ id: pipelineId, stalledDays: 5 });
    expect(await set(null)).toMatchObject({ stalledDays: null });
  });

  it("is 404 for another account's pipeline, which stays as it is", async () => {
    const { pipelines, pipelineId } = await boardWorld();
    const sut = new SetPipelineStalledUseCase(pipelines);
    await expect(
      sut.execute({ accountId: "b", id: pipelineId, days: 5 }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NOT_FOUND });
    expect((await pipelines.findById("a", pipelineId))?.stalledDays).toBeNull();
  });
});
