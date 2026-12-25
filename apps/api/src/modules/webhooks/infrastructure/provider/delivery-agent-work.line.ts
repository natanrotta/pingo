import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentWorkLine } from "@modules/ai-actions/domain/provider/agent-work-line.interface";
import type { AgentQueueRef } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IEventDeliveryQueue } from "@modules/webhooks/domain/provider/event-delivery-queue.interface";

/** The works of the agents wait with every other delivery. Should the ask for
 *  the job fail, the row is found by the next sweep. */
@injectable()
export class DeliveryAgentWorkLine implements IAgentWorkLine {
  constructor(
    @inject(DI_TOKENS.EventDeliveryQueue)
    private readonly queue: IEventDeliveryQueue,
  ) {}

  deliver(
    { accountId, agentId }: AgentQueueRef,
    subject: string,
  ): Promise<void> {
    return this.queue.deliver({ accountId, agentId, subject });
  }
}
