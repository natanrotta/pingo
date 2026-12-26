import type {
  EventOperations,
  EventOperationsFilter,
} from "@pingo/shared-types";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";

@injectable()
export class ListEventOperationsUseCase {
  constructor(
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    private readonly deliveries: IWebhookDeliveriesRepository,
  ) {}
  execute(
    accountId: string,
    filter: EventOperationsFilter,
  ): Promise<EventOperations> {
    return this.deliveries.operations(accountId, filter);
  }
}
