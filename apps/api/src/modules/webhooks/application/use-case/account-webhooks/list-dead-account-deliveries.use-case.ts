import { inject, injectable } from "tsyringe";
import type { AccountWebhookDeliveryDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import { accountWebhookNotFound } from "./account-webhook-errors";

const MAX_DELIVERIES = 50;

/** What a webhook of the account never accepted. */
@injectable()
export class ListDeadAccountDeliveriesUseCase {
  constructor(
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    private readonly deliveries: IWebhookDeliveriesRepository,
  ) {}

  async execute(
    accountId: string,
    webhookId: string,
  ): Promise<AccountWebhookDeliveryDTO[]> {
    if (!(await this.webhooks.findById(accountId, webhookId))) {
      throw accountWebhookNotFound();
    }
    const dead = await this.deliveries.listDeadOfWebhook(
      { accountId, webhookId },
      MAX_DELIVERIES,
    );
    return dead.map((delivery) => delivery.toJSON());
  }
}
