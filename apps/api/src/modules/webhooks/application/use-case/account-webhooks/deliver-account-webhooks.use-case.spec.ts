import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import type { WebhookResult } from "@modules/webhooks/domain/provider/webhook-sender.interface";
import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";
import { mockAccountWebhooksRepository } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { mockWebhookDeliveriesRepository } from "@modules/webhooks/test/mock-webhook-deliveries.repository";
import { makeDelivery } from "@modules/webhooks/test/webhook-delivery.factory";
import {
  fakeContentCipher,
  mockAppConfig,
  mockLoggerProvider,
} from "@test/mocks";
import { DeliverAccountWebhooksUseCase } from "./deliver-account-webhooks.use-case";

const work = { accountId: "account-1", webhookId: "webhook-1" };
const failed = (statusCode: number, retryable: boolean): WebhookResult => ({
  ok: false,
  retryable,
  statusCode,
  error: "http_error",
});

const setup = (answer: WebhookResult = { ok: true, statusCode: 200 }) => {
  const webhooks = mockAccountWebhooksRepository();
  const deliveries = mockWebhookDeliveriesRepository();
  const cipher = fakeContentCipher();
  webhooks.findById.mockResolvedValue(
    makeAccountWebhook({
      sealedSecret: cipher.seal(
        accountWebhookSecretContext("webhook-1"),
        "whsec_c2VjcmV0",
      ),
    }),
  );
  webhooks.listAdmins.mockResolvedValue([
    { name: "Bia", email: "bia@e.com", language: "pt-BR" },
    { name: "Ann", email: "ann@e.com", language: "en" },
  ]);
  const send = vi.fn(async () => answer);
  const mail = { send: vi.fn(async (_input: { to: string }) => undefined) };
  const logger = mockLoggerProvider();
  const sut = new DeliverAccountWebhooksUseCase(
    deliveries,
    webhooks,
    { send },
    cipher,
    mail,
    mockAppConfig({ WEBHOOK_MAX_ATTEMPTS: 8 }),
    logger,
  );
  const run = async (attempts = 1) => {
    const delivery = makeDelivery(work, { attempts });
    deliveries.claimNext.mockResolvedValueOnce(delivery);
    await sut.execute(work);
    return delivery;
  };
  return { run, webhooks, deliveries, send, mail, logger };
};

describe("DeliverAccountWebhooksUseCase", () => {
  it("sends with the webhook's one secret, both ways, and forgets the failures", async () => {
    const { run, webhooks, deliveries, send } = setup();
    const { id, event } = await run();
    expect(send).toHaveBeenCalledExactlyOnceWith({
      url: "https://e.com/hook",
      secret: "whsec_c2VjcmV0",
      receiverSecret: "whsec_c2VjcmV0",
      event,
    });
    expect(deliveries.markDelivered).toHaveBeenCalledWith(
      expect.objectContaining({ id }),
      200,
    );
    expect(webhooks.recordDelivered).toHaveBeenCalledWith(work);
  });

  it("an attempt that may still work is not a failure of the webhook", async () => {
    const { run, webhooks, deliveries } = setup(failed(500, true));
    const { id } = await run();
    expect(deliveries.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({ id }),
      expect.objectContaining({ retryAt: expect.any(Date) }),
    );
    expect(webhooks.recordDead).not.toHaveBeenCalled();
  });

  it.each([401, 403])(
    "tries again after a %i: the new secret may still be on its way",
    async (status) => {
      const { run, webhooks } = setup(failed(status, false));
      await run();
      expect(webhooks.recordDead).not.toHaveBeenCalled();
      await run(8);
      expect(webhooks.recordDead).toHaveBeenCalledTimes(1);
    },
  );

  it("the eighth one is: it counts, and warns nobody yet", async () => {
    const { run, webhooks, mail } = setup(failed(500, true));
    await run(8);
    expect(webhooks.recordDead).toHaveBeenCalledExactlyOnceWith(work, {
      gone: false,
      max: 20,
    });
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("warns every ADMIN once, in their language, when it pauses", async () => {
    const { run, webhooks, mail } = setup(failed(410, false));
    webhooks.recordDead.mockResolvedValueOnce("gone");
    await run();
    expect(webhooks.recordDead).toHaveBeenCalledWith(
      work,
      expect.objectContaining({ gone: true }),
    );
    expect(mail.send.mock.calls.map(([sent]) => sent)).toEqual([
      expect.objectContaining({
        to: "bia@e.com",
        subject: expect.stringContaining("pausado"),
      }),
      expect.objectContaining({
        to: "ann@e.com",
        subject: expect.stringContaining("paused"),
      }),
    ]);
  });

  it("a mail that does not go out stops neither the others nor the line", async () => {
    const { run, webhooks, mail, logger } = setup(failed(410, false));
    webhooks.recordDead.mockResolvedValueOnce("gone");
    mail.send.mockRejectedValueOnce(new Error("smtp"));
    await run();
    expect(mail.send).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("bia@e.com");
  });

  it("sends nothing unsigned", async () => {
    const { run, webhooks, deliveries, send } = setup();
    webhooks.findById.mockResolvedValueOnce(makeAccountWebhook());
    const { id } = await run();
    expect(send).not.toHaveBeenCalled();
    expect(deliveries.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({ id }),
      {
        statusCode: null,
        error: "unreadable",
        retryAt: null,
      },
    );
  });
});
