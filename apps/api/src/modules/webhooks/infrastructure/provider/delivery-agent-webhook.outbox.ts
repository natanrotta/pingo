import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  ActionWebhookMessage,
  IAgentWebhookOutbox,
} from "@modules/ai-actions/domain/provider/agent-webhook-outbox.interface";
import type { IEventDeliveryQueue } from "@modules/webhooks/domain/provider/event-delivery-queue.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import { actionSubject } from "@modules/webhooks/domain/value-object/delivery-work";

/** An agent's deliveries wait with every other one. Should the ask for the job
 *  fail, the row is found by the next sweep. */
@injectable()
export class DeliveryAgentWebhookOutbox implements IAgentWebhookOutbox {
  constructor(
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    private readonly deliveries: IWebhookDeliveriesRepository,
    @inject(DI_TOKENS.EventDeliveryQueue)
    private readonly queue: IEventDeliveryQueue,
  ) {}

  async add({
    accountId,
    agentId,
    actionId,
    event,
  }: ActionWebhookMessage): Promise<void> {
    const work = { accountId, agentId, subject: actionSubject(actionId) };
    await this.deliveries.addForAgent({ work, event, eventType: event.type });
    await this.queue.deliver(work);
  }
}
