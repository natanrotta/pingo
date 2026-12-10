import { InMemoryPipelineWebhooksRepository } from "@modules/pipeline/test/in-memory-pipeline-webhooks.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher } from "@test/mocks";
import { SetPipelineWebhookActiveUseCase } from "./set-pipeline-webhook-active.use-case";

describe("SetPipelineWebhookActiveUseCase", () => {
  it("pauses and resumes a webhook of the account", async () => {
    const webhooks = new InMemoryPipelineWebhooksRepository();
    const hook = webhooks.seed();
    const sut = new SetPipelineWebhookActiveUseCase(
      webhooks,
      fakeContentCipher(),
    );
    expect(
      await sut.execute({ accountId: "a", id: hook.id, isActive: false }),
    ).toMatchObject({ id: hook.id, isActive: false });
    expect(webhooks.rows.get(hook.id)?.isActive).toBe(false);
    expect(
      (await sut.execute({ accountId: "a", id: hook.id, isActive: true }))
        .isActive,
    ).toBe(true);
  });

  it("is 404 for another account's webhook, which stays as it is", async () => {
    const webhooks = new InMemoryPipelineWebhooksRepository();
    const hook = webhooks.seed();
    const sut = new SetPipelineWebhookActiveUseCase(
      webhooks,
      fakeContentCipher(),
    );
    await expect(
      sut.execute({ accountId: "b", id: hook.id, isActive: false }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND });
    expect(webhooks.rows.get(hook.id)?.isActive).toBe(true);
  });
});
