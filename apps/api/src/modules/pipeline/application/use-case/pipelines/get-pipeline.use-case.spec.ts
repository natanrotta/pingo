import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetPipelineUseCase } from "./get-pipeline.use-case";

describe("GetPipelineUseCase", () => {
  it("reads an origin with its group and stages, and is 404 for another account", async () => {
    const { groups, pipelines, stages } = pipelineWorld();
    const sut = new GetPipelineUseCase(groups, pipelines, stages);
    const main = await groups.ensureDefault("a");
    const { pipeline } = await pipelines.create("a", {
      groupId: main.id,
      name: "Inbound",
    });
    const detail = await sut.execute("a", pipeline.id);
    expect(detail.group.id).toBe(main.id);
    expect(detail.stages.map((stage) => stage.position)).toEqual([0, 1]);
    await expect(sut.execute("b", pipeline.id)).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
  });
});
