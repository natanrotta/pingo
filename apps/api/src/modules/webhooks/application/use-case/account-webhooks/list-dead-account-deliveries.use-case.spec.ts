import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";
import { mockAccountWebhooksRepository } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { mockWebhookDeliveriesRepository } from "@modules/webhooks/test/mock-webhook-deliveries.repository";
import { makeDelivery } from "@modules/webhooks/test/webhook-delivery.factory";
import { ErrorCodes } from "@shared/error/error-codes";
import { ListDeadAccountDeliveriesUseCase } from "./list-dead-account-deliveries.use-case";

const work = { accountId: "account-1", webhookId: "webhook-1" };

describe("ListDeadAccountDeliveriesUseCase", () => {
  it("lists what the webhook never accepted, with no body", async () => {
    const webhooks = mockAccountWebhooksRepository();
    const deliveries = mockWebhookDeliveriesRepository();
    webhooks.findById.mockResolvedValueOnce(makeAccountWebhook());
    deliveries.listDeadOfWebhook.mockResolvedValueOnce([
      makeDelivery(work, {
        id: "d1",
        eventType: "deal.won",
        attempts: 8,
        lastStatusCode: 500,
        lastError: "http_error",
      }),
    ]);
    const sut = new ListDeadAccountDeliveriesUseCase(webhooks, deliveries);
    expect(await sut.execute("account-1", "webhook-1")).toEqual([
      {
        id: "d1",
        eventType: "deal.won",
        attempts: 8,
        lastStatusCode: 500,
        lastError: "http_error",
        createdAt: "2025-01-01T00:00:00.000Z",
      },
    ]);
    expect(deliveries.listDeadOfWebhook).toHaveBeenCalledWith(work, 50);
  });

  it("does not find another account's webhook", async () => {
    const deliveries = mockWebhookDeliveriesRepository();
    const sut = new ListDeadAccountDeliveriesUseCase(
      mockAccountWebhooksRepository(),
      deliveries,
    );
    await expect(sut.execute("account-2", "webhook-1")).rejects.toMatchObject({
      code: ErrorCodes.ACCOUNT_WEBHOOK_NOT_FOUND,
    });
    expect(deliveries.listDeadOfWebhook).not.toHaveBeenCalled();
  });
});
