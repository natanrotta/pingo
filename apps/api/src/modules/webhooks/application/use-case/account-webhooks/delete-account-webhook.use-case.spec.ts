import { mockAccountWebhooksRepository } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { mockLoggerProvider } from "@test/mocks";
import { DeleteAccountWebhookUseCase } from "./delete-account-webhook.use-case";

describe("DeleteAccountWebhookUseCase", () => {
  it("deletes the account's, and does not find another account's", async () => {
    const webhooks = mockAccountWebhooksRepository();
    const logger = mockLoggerProvider();
    const sut = new DeleteAccountWebhookUseCase(webhooks, logger);
    webhooks.delete.mockResolvedValueOnce(true);
    await sut.execute("account-1", "webhook-1", "user-1");
    expect(webhooks.delete).toHaveBeenCalledWith(
      "account-1",
      "webhook-1",
      "user-1",
    );
    expect(logger.info).toHaveBeenCalledWith(
      { accountId: "account-1", userId: "user-1", webhookId: "webhook-1" },
      expect.any(String),
    );

    await expect(
      sut.execute("account-2", "webhook-1", "user-1"),
    ).rejects.toMatchObject({ code: ErrorCodes.ACCOUNT_WEBHOOK_NOT_FOUND });
    expect(logger.info).toHaveBeenCalledTimes(1);
  });
});
