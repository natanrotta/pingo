import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IWebhookQueue } from "@modules/webhooks/domain/provider/webhook-queue.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** Makes a dead webhook pending again, with all its attempts and the same
 *  `eventId`, and asks for its URL's `webhook-deliver` job. */
@injectable()
export class ResendDeliveryUseCase {
  constructor(
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    private readonly deliveries: IWebhookDeliveriesRepository,
    @inject(DI_TOKENS.WebhookQueue)
    private readonly queue: IWebhookQueue,
  ) {}

  async execute(
    accountId: string,
    deviceId: string,
    deliveryId: string,
  ): Promise<void> {
    const target = await this.deliveries.resend(
      accountId,
      deviceId,
      deliveryId,
    );
    if (!target) {
      throw new NotFoundError(
        "Webhook delivery not found",
        undefined,
        ErrorCodes.WEBHOOK_DELIVERY_NOT_FOUND,
      );
    }
    await this.queue.deliver(target);
  }
}
