import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { CreatePipelineGroupUseCase } from "./create-pipeline-group.use-case";

describe("CreatePipelineGroupUseCase", () => {
  it("creates after the default group; the name is the account's alone, whatever its case", async () => {
    const { groups } = pipelineWorld();
    const sut = new CreatePipelineGroupUseCase(groups);
    await expect(
      sut.execute({
        accountId: "a",
        name: "Vendas",
        color: "teal",
        emoji: "💼",
      }),
    ).resolves.toMatchObject({ name: "Vendas", isDefault: false, position: 1 });
    await expect(
      sut.execute({
        accountId: "a",
        name: "VENDAS",
        color: "red",
        emoji: "🔥",
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.PIPELINE_GROUP_NAME_TAKEN,
    });
    await expect(
      sut.execute({ accountId: "a", name: "geral", color: "red", emoji: "🔥" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_GROUP_NAME_TAKEN });
  });
});
