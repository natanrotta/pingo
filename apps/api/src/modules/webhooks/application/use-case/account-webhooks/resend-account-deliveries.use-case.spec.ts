import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";
import {
  mockAccountWebhooksRepository,
  mockEventDeliveryQueue,
} from "@modules/webhooks/test/mock-account-webhooks.repository";
import { mockWebhookDeliveriesRepository } from "@modules/webhooks/test/mock-webhook-deliveries.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { ResendAccountDeliveriesUseCase } from "./resend-account-deliveries.use-case";

const work = { accountId: "account-1", webhookId: "webhook-1" };

const setup = (resent: number) => {
  const webhooks = mockAccountWebhooksRepository();
  webhooks.findById.mockResolvedValue(makeAccountWebhook());
  const deliveries = mockWebhookDeliveriesRepository();
  deliveries.resendOfWebhook.mockResolvedValue(resent);
  const queue = mockEventDeliveryQueue();
  const sut = new ResendAccountDeliveriesUseCase(webhooks, deliveries, queue);
  return { sut, webhooks, deliveries, queue };
};

describe("ResendAccountDeliveriesUseCase", () => {
  it("queues every dead delivery again, and asks for them once", async () => {
    const { sut, deliveries, queue } = setup(3);
    expect(await sut.execute("account-1", "webhook-1")).toEqual({ resent: 3 });
    expect(deliveries.resendOfWebhook).toHaveBeenCalledWith(work, undefined);
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(work);
  });

  it("queues one, and says when it is not there", async () => {
    const one = setup(1);
    await one.sut.execute("account-1", "webhook-1", "d1");
    expect(one.deliveries.resendOfWebhook).toHaveBeenCalledWith(work, "d1");

    const none = setup(0);
    await expect(
      none.sut.execute("account-1", "webhook-1", "d1"),
    ).rejects.toMatchObject({ code: ErrorCodes.WEBHOOK_DELIVERY_NOT_FOUND });
    expect(none.queue.deliver).not.toHaveBeenCalled();
  });

  it("with none to send, all is done", async () => {
    const { sut, queue } = setup(0);
    expect(await sut.execute("account-1", "webhook-1")).toEqual({ resent: 0 });
    expect(queue.deliver).not.toHaveBeenCalled();
  });

  it("does not find another account's webhook", async () => {
    const { sut, webhooks, deliveries } = setup(1);
    webhooks.findById.mockResolvedValueOnce(null);
    await expect(sut.execute("account-2", "webhook-1")).rejects.toMatchObject({
      code: ErrorCodes.ACCOUNT_WEBHOOK_NOT_FOUND,
    });
    expect(deliveries.resendOfWebhook).not.toHaveBeenCalled();
  });
});
