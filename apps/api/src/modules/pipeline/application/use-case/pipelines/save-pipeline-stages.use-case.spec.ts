import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { SavePipelineStagesUseCase } from "./save-pipeline-stages.use-case";

async function setup() {
  const world = pipelineWorld();
  const { groups, pipelines, stages, deals } = world;
  const sut = new SavePipelineStagesUseCase(groups, pipelines, stages);
  const main = await groups.ensureDefault("a");
  const {
    pipeline,
    stages: [base],
  } = await pipelines.create("a", {
    groupId: main.id,
    name: "Inbound",
  });
  return { ...world, sut, pipelineId: pipeline.id, base: base! };
}

describe("SavePipelineStagesUseCase", () => {
  it("creates, renames and reorders the stages between Base and Concluído", async () => {
    const { sut, pipelineId } = await setup();
    const first = await sut.execute({
      accountId: "a",
      id: pipelineId,
      stages: [
        { name: "Contato", color: "blue" },
        { name: "Proposta", color: "pink" },
      ],
      origin: SYSTEM_ORIGIN,
    });
    expect(first.stages.map((s) => [s.name, s.kind, s.position])).toEqual([
      ["Base", "ENTRY", 0],
      ["Contato", "CUSTOM", 1],
      ["Proposta", "CUSTOM", 2],
      ["Concluído", "EXIT", 3],
    ]);
    const [, contato, proposta] = first.stages;
    const second = await sut.execute({
      accountId: "a",
      id: pipelineId,
      stages: [
        { id: proposta!.id, name: "Proposta enviada", color: "red" },
        { id: contato!.id, name: "Contato", color: "blue" },
      ],
      origin: SYSTEM_ORIGIN,
    });
    expect(second.stages.map((s) => [s.name, s.color])).toEqual([
      ["Base", "gray"],
      ["Proposta enviada", "red"],
      ["Contato", "blue"],
      ["Concluído", "green"],
    ]);
  });

  it("sends the deals of a deleted stage to the end of Base, in their order, and counts them", async () => {
    const { sut, pipelineId, deals, stages, base } = await setup();
    const saved = await sut.execute({
      accountId: "a",
      id: pipelineId,
      stages: [
        { name: "Contato", color: "blue" },
        { name: "Proposta", color: "pink" },
      ],
      origin: SYSTEM_ORIGIN,
    });
    const [, contato, proposta] = await stages.listByPipeline("a", pipelineId);
    deals.addContact({ id: "c0" });
    const inBase = (await deals.create("a", {
      pipelineId: base!.pipelineId,
      stageId: base!.id,
      contactId: "c0",
      tagIds: [],
    }))!;
    deals.addContact({ id: "c2" });
    const second = (await deals.create("a", {
      pipelineId: proposta!.pipelineId,
      stageId: proposta!.id,
      contactId: "c2",
      tagIds: [],
    }))!;
    deals.addContact({ id: "c1" });
    const first = (await deals.create("a", {
      pipelineId: contato!.pipelineId,
      stageId: contato!.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    expect(saved.stages.every((stage) => stage.dealCount === 0)).toBe(true);

    const after = await sut.execute({
      accountId: "a",
      id: pipelineId,
      stages: [],
      origin: SYSTEM_ORIGIN,
    });

    expect(after.stages.map((s) => [s.name, s.dealCount])).toEqual([
      ["Base", 3],
      ["Concluído", 0],
    ]);
    const column = await deals.listByStage("a", base.id);
    expect(column.map((deal) => deal.id)).toEqual([
      inBase.id,
      first.id,
      second.id,
    ]);
  });

  it("is 404 for another account's origin, and leaves it as it was", async () => {
    const { sut, pipelineId, stages } = await setup();
    await expect(
      sut.execute({
        accountId: "b",
        id: pipelineId,
        stages: [],
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
    expect(await stages.listByPipeline("a", pipelineId)).toHaveLength(2);
  });
});
