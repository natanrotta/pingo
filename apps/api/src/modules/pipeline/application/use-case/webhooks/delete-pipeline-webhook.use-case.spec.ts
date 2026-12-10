import { InMemoryPipelineWebhooksRepository } from "@modules/pipeline/test/in-memory-pipeline-webhooks.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { DeletePipelineWebhookUseCase } from "./delete-pipeline-webhook.use-case";

describe("DeletePipelineWebhookUseCase", () => {
  it("deletes a webhook of the account for good", async () => {
    const webhooks = new InMemoryPipelineWebhooksRepository();
    const hook = webhooks.seed();
    await new DeletePipelineWebhookUseCase(webhooks).execute("a", hook.id);
    expect(webhooks.rows.has(hook.id)).toBe(false);
    expect(await webhooks.findConfigInternal(hook.publicId)).toBeNull();
  });

  it("is 404 for another account's webhook, which stays", async () => {
    const webhooks = new InMemoryPipelineWebhooksRepository();
    const hook = webhooks.seed();
    await expect(
      new DeletePipelineWebhookUseCase(webhooks).execute("b", hook.id),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND });
    expect(webhooks.rows.has(hook.id)).toBe(true);
  });
});
