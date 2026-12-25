import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { DeletePipelineUseCase } from "./delete-pipeline.use-case";

describe("DeletePipelineUseCase", () => {
  it("deletes an origin with its stages and deals, and is 404 for another account", async () => {
    const { groups, pipelines, stages, deals } = pipelineWorld();
    const sut = new DeletePipelineUseCase(pipelines);
    const main = await groups.ensureDefault("a");
    const created = await pipelines.create("a", {
      groupId: main.id,
      name: "Inbound",
    });
    deals.addContact({ id: "c1" });
    (await deals.create("a", {
      pipelineId: created.stages[0]!.pipelineId,
      stageId: created.stages[0]!.id,
      contactId: "c1",
      tagIds: [],
    }))!;

    await expect(
      sut.execute("b", created.pipeline.id, SYSTEM_ORIGIN),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
    await sut.execute("a", created.pipeline.id, SYSTEM_ORIGIN);
    expect(pipelines.rows.size).toBe(0);
    expect(stages.rows.size).toBe(0);
    expect(deals.rows.size).toBe(0);
  });
});
