import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEventDeliveryQueue } from "@modules/webhooks/domain/provider/event-delivery-queue.interface";
import type { EventWork } from "@modules/webhooks/domain/value-object/delivery-work";
import type { IJobQueue } from "@shared/provider";

export const EVENT_RELAY_QUEUE = "event-relay";
export const EVENT_DELIVER_QUEUE = "event-deliver";

export interface EventRelayJob {
  accountId: string;
}

export const eventWorkKey = (work: EventWork): string =>
  "webhookId" in work ? work.webhookId : `${work.agentId}/${work.subject}`;

/** Asked with no time, a job is for now, and brings forward the one that waits
 *  for a retry or for the end of a mass operation. */
@injectable()
export class JobEventDeliveryQueue implements IEventDeliveryQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  relay(accountId: string, runAt = new Date()): Promise<void> {
    const job: EventRelayJob = { accountId };
    return this.queue.enqueue(EVENT_RELAY_QUEUE, job, {
      key: accountId,
      runAt,
    });
  }

  deliver(work: EventWork, runAt = new Date()): Promise<void> {
    return this.queue.enqueue(EVENT_DELIVER_QUEUE, work, {
      key: eventWorkKey(work),
      runAt,
    });
  }
}
