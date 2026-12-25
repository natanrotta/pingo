import { inject, injectable } from "tsyringe";
import type { ResendAllDeliveriesDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEventDeliveryQueue } from "@modules/webhooks/domain/provider/event-delivery-queue.interface";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { accountWebhookNotFound } from "./account-webhook-errors";

/** Makes one dead delivery of a webhook pending again, or every one, with all
 *  its attempts and the same `eventId`. */
@injectable()
export class ResendAccountDeliveriesUseCase {
  constructor(
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    private readonly deliveries: IWebhookDeliveriesRepository,
    @inject(DI_TOKENS.EventDeliveryQueue)
    private readonly queue: IEventDeliveryQueue,
  ) {}

  async execute(
    accountId: string,
    webhookId: string,
    deliveryId?: string,
  ): Promise<ResendAllDeliveriesDTO> {
    if (!(await this.webhooks.findById(accountId, webhookId))) {
      throw accountWebhookNotFound();
    }
    const work = { accountId, webhookId };
    const resent = await this.deliveries.resendOfWebhook(work, deliveryId);
    if (deliveryId && resent === 0) {
      throw new NotFoundError(
        "Webhook delivery not found",
        undefined,
        ErrorCodes.WEBHOOK_DELIVERY_NOT_FOUND,
      );
    }
    if (resent > 0) await this.queue.deliver(work);
    return { resent };
  }
}
