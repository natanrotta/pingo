import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { UpdatePipelineGroupUseCase } from "./update-pipeline-group.use-case";

describe("UpdatePipelineGroupUseCase", () => {
  it("renames even the default group, refuses a taken name, and is 404 for another account", async () => {
    const { groups } = pipelineWorld();
    const sut = new UpdatePipelineGroupUseCase(groups);
    const main = await groups.ensureDefault("a");
    await groups.create("a", { name: "Vendas", color: "teal", emoji: "💼" });

    await expect(
      sut.execute({
        accountId: "a",
        id: main.id,
        name: "Principal",
        emoji: "⭐",
      }),
    ).resolves.toMatchObject({
      name: "Principal",
      emoji: "⭐",
      isDefault: true,
    });
    await expect(
      sut.execute({ accountId: "a", id: main.id, name: "vendas" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_GROUP_NAME_TAKEN });
    await expect(
      sut.execute({ accountId: "b", id: main.id, color: "red" }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.PIPELINE_GROUP_NOT_FOUND,
    });
  });
});
