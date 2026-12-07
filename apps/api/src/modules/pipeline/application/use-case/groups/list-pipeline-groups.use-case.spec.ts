import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import { ListPipelineGroupsUseCase } from "./list-pipeline-groups.use-case";

describe("ListPipelineGroupsUseCase", () => {
  it("makes the default group on the first visit, and lists it first with its origins", async () => {
    const { groups, pipelines } = pipelineWorld();
    const sut = new ListPipelineGroupsUseCase(groups, pipelines);

    const first = await sut.execute("a");
    expect(first).toEqual([
      expect.objectContaining({
        name: "Geral",
        isDefault: true,
        pipelines: [],
      }),
    ]);

    const sales = await groups.create("a", {
      name: "Vendas",
      color: "teal",
      emoji: "💼",
    });
    await pipelines.create("a", { groupId: sales.id, name: "Inbound" });
    await pipelines.create("b", { groupId: "other", name: "Alheia" });

    const listed = await sut.execute("a");
    expect(listed.map((group) => group.name)).toEqual(["Geral", "Vendas"]);
    expect(listed[1]?.pipelines).toEqual([
      expect.objectContaining({ name: "Inbound", dealCount: 0, stageCount: 2 }),
    ]);
    expect(groups.rows.size).toBe(2);
  });
});
