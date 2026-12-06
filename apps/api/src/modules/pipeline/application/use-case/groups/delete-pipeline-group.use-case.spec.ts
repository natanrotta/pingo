import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { DeletePipelineGroupUseCase } from "./delete-pipeline-group.use-case";

describe("DeletePipelineGroupUseCase", () => {
  it("moves its origins after the default group's, then deletes it", async () => {
    const { groups, pipelines } = pipelineWorld();
    const sut = new DeletePipelineGroupUseCase(groups);
    const main = await groups.ensureDefault("a");
    const sales = await groups.create("a", {
      name: "Vendas",
      color: "teal",
      emoji: "💼",
    });
    await pipelines.create("a", { groupId: main.id, name: "Geral 1" });
    const moved = await pipelines.create("a", {
      groupId: sales.id,
      name: "Inbound",
    });

    await sut.execute("a", sales.id);

    expect(groups.rows.has(sales.id)).toBe(false);
    expect(await pipelines.findById("a", moved.pipeline.id)).toMatchObject({
      groupId: main.id,
      position: 1,
    });
  });

  it("never deletes the default group, and is 404 for another account", async () => {
    const { groups } = pipelineWorld();
    const sut = new DeletePipelineGroupUseCase(groups);
    const main = await groups.ensureDefault("a");
    await expect(sut.execute("a", main.id)).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.PIPELINE_GROUP_DEFAULT,
    });
    await expect(sut.execute("b", main.id)).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.PIPELINE_GROUP_NOT_FOUND,
    });
  });
});
