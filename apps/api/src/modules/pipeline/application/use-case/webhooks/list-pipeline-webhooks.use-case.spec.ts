import { webhookWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher } from "@test/mocks";
import { ListPipelineWebhooksUseCase } from "./list-pipeline-webhooks.use-case";

describe("ListPipelineWebhooksUseCase", () => {
  it("lists the pipeline's webhooks, the newest first, each with its token opened", async () => {
    const { webhooks, pipelines, pipelineId } = await webhookWorld();
    const cipher = fakeContentCipher();
    const older = webhooks.seed({ pipelineId, name: "Antigo" });
    const newer = webhooks.seed({
      pipelineId,
      name: "Novo",
      publicId: "wh_new",
      sealedToken: cipher.seal("pipeline-webhook:wh_new", "whsec_x"),
    });
    webhooks.seed({ pipelineId: "another" });
    webhooks.seed({ pipelineId, accountId: "b" });
    const sut = new ListPipelineWebhooksUseCase(webhooks, pipelines, cipher);

    const { webhooks: listed } = await sut.execute("a", pipelineId);
    expect(listed.map(({ id }) => id)).toEqual([newer.id, older.id]);
    expect(listed.map(({ token }) => token)).toEqual(["whsec_x", null]);
  });

  it("is 404 for a pipeline of another account", async () => {
    const { webhooks, pipelines, pipelineId } = await webhookWorld();
    const sut = new ListPipelineWebhooksUseCase(
      webhooks,
      pipelines,
      fakeContentCipher(),
    );
    await expect(sut.execute("b", pipelineId)).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
  });
});
