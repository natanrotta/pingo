import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";
import {
  mockAccountWebhooksRepository,
  mockEventDeliveryQueue,
} from "@modules/webhooks/test/mock-account-webhooks.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher, mockLoggerProvider } from "@test/mocks";
import { UpdateAccountWebhookUseCase } from "./update-account-webhook.use-case";

const URL = "https://old.example.com/hook";

const setup = () => {
  const webhooks = mockAccountWebhooksRepository();
  const saved = makeAccountWebhook({ url: URL, pipelineIds: ["deleted"] });
  webhooks.findById.mockResolvedValue(saved);
  webhooks.update.mockResolvedValue(saved);
  const queue = mockEventDeliveryQueue();
  const pipelines = {
    listSummaries: vi.fn(async () => [{ pipeline: { id: "p1" } }]),
  };
  const cipher = fakeContentCipher();
  const logger = mockLoggerProvider();
  const sut = new UpdateAccountWebhookUseCase(
    webhooks,
    pipelines as unknown as IPipelinesRepository,
    queue,
    cipher,
    logger,
  );
  const update = (change: Parameters<typeof sut.execute>[2]) =>
    sut.execute("account-1", "webhook-1", change, "user-1");
  return { update, webhooks, queue, cipher, logger };
};

describe("UpdateAccountWebhookUseCase", () => {
  it("changes it, and asks for nothing", async () => {
    const { update, webhooks, queue } = setup();
    const change = { eventTypes: ["deal.lost" as const], paused: true };
    expect(await update(change)).not.toHaveProperty("secret");
    expect(webhooks.update).toHaveBeenCalledWith(
      "account-1",
      "webhook-1",
      change,
      "user-1",
    );
    expect(queue.deliver).not.toHaveBeenCalled();
  });

  it("gives another URL another secret, answered once", async () => {
    const { update, webhooks, queue, cipher, logger } = setup();
    const url = "https://new.example.com/hook";
    const { secret } = await update({ url });
    expect(secret).toMatch(/^whsec_/);
    const change = webhooks.update.mock.calls[0]![2];
    expect(change.url).toBe(url);
    expect(
      cipher.open(
        accountWebhookSecretContext("webhook-1"),
        change.sealedSecret!,
      ),
    ).toBe(secret);
    expect(logger.info).toHaveBeenCalledWith(
      {
        accountId: "account-1",
        userId: "user-1",
        webhookId: "webhook-1",
        changed: ["url"],
      },
      expect.any(String),
    );

    // What waited for the old one goes to it at once.
    expect(queue.deliver).toHaveBeenCalledTimes(1);

    // The form sends the URL back as it was.
    expect(await update({ url: URL })).not.toHaveProperty("secret");
    expect(queue.deliver).toHaveBeenCalledTimes(1);
  });

  it("started again, asks for what it was owed", async () => {
    const { update, queue } = setup();
    await update({ paused: false });
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith({
      accountId: "account-1",
      webhookId: "webhook-1",
    });
  });

  it("does not find another account's, or one deleted meanwhile", async () => {
    const { update, webhooks, queue } = setup();
    const notFound = { code: ErrorCodes.ACCOUNT_WEBHOOK_NOT_FOUND };
    webhooks.update.mockResolvedValueOnce(null);
    await expect(update({ paused: false })).rejects.toMatchObject(notFound);
    webhooks.findById.mockResolvedValueOnce(null);
    await expect(update({ paused: false })).rejects.toMatchObject(notFound);
    expect(webhooks.update).toHaveBeenCalledTimes(1);
    expect(queue.deliver).not.toHaveBeenCalled();
  });

  it("refuses a pipeline that is not of the account, but not one it had and was deleted", async () => {
    const { update, webhooks } = setup();
    await expect(update({ pipelineIds: ["other"] })).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
    expect(webhooks.update).not.toHaveBeenCalled();
    await update({ pipelineIds: ["deleted", "p1"] });
    expect(webhooks.update).toHaveBeenCalledTimes(1);
  });
});
