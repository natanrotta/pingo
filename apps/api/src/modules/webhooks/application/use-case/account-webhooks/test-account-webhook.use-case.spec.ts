import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";
import { FakeWebhookSender } from "@modules/webhooks/test/fake-webhook-sender";
import { mockAccountWebhooksRepository } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher, mockLoggerProvider } from "@test/mocks";
import { TestAccountWebhookUseCase } from "./test-account-webhook.use-case";

const setup = () => {
  const webhooks = mockAccountWebhooksRepository();
  const cipher = fakeContentCipher();
  webhooks.findById.mockResolvedValue(
    makeAccountWebhook({
      sealedSecret: cipher.seal(
        accountWebhookSecretContext("webhook-1"),
        "whsec_c2VjcmV0",
      ),
      paused: { at: new Date(), reason: "failures" },
    }),
  );
  const sender = new FakeWebhookSender();
  const logger = mockLoggerProvider();
  const sut = new TestAccountWebhookUseCase(webhooks, sender, cipher, logger);
  const run = () =>
    sut.execute("account-1", "webhook-1", { eventType: "deal.won" }, "user-1");
  return { run, webhooks, sender, logger };
};

describe("TestAccountWebhookUseCase", () => {
  it("sends the example of the event, signed and marked, even while paused", async () => {
    const { run, sender, webhooks, logger } = setup();
    expect(await run()).toMatchObject({ delivered: true, error: null });
    expect(sender.sent).toEqual([
      {
        url: "https://e.com/hook",
        secret: "whsec_c2VjcmV0",
        receiverSecret: "whsec_c2VjcmV0",
        event: expect.objectContaining({ type: "deal.won", test: true }),
      },
    ]);
    expect(webhooks.recordDead).not.toHaveBeenCalled();
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain("e.com");
  });

  it("does not find another account's, nor sends with no secret", async () => {
    const other = setup();
    other.webhooks.findById.mockResolvedValueOnce(null);
    await expect(other.run()).rejects.toMatchObject({
      code: ErrorCodes.ACCOUNT_WEBHOOK_NOT_FOUND,
    });

    const unreadable = setup();
    unreadable.webhooks.findById.mockResolvedValueOnce(makeAccountWebhook());
    await expect(unreadable.run()).rejects.toMatchObject({
      code: ErrorCodes.INTERNAL_ERROR,
    });
    expect([...other.sender.sent, ...unreadable.sender.sent]).toEqual([]);
  });
});
