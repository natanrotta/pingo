import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { CreatePipelineUseCase } from "./create-pipeline.use-case";

describe("CreatePipelineUseCase", () => {
  it("creates in the default group when none is given, born with Base and Concluído", async () => {
    const { groups, pipelines } = pipelineWorld();
    const sut = new CreatePipelineUseCase(groups, pipelines);
    const detail = await sut.execute({ accountId: "a", name: "Inbound" });
    expect(detail.group).toMatchObject({ name: "Geral", isDefault: true });
    expect(detail.pipeline).toMatchObject({ name: "Inbound", position: 0 });
    expect(detail.stages.map((stage) => [stage.name, stage.kind])).toEqual([
      ["Base", "ENTRY"],
      ["Concluído", "EXIT"],
    ]);
  });

  it("creates in the group given, and refuses another account's group or a taken name", async () => {
    const { groups, pipelines } = pipelineWorld();
    const sut = new CreatePipelineUseCase(groups, pipelines);
    const sales = await groups.create("a", {
      name: "Vendas",
      color: "teal",
      emoji: "💼",
    });
    await expect(
      sut.execute({ accountId: "a", name: "Inbound", groupId: sales.id }),
    ).resolves.toMatchObject({ group: { id: sales.id } });
    await expect(
      sut.execute({ accountId: "b", name: "X", groupId: sales.id }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.PIPELINE_GROUP_NOT_FOUND,
    });
    await expect(
      sut.execute({ accountId: "a", name: "INBOUND" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NAME_TAKEN });
  });
});
