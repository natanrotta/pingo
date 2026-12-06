import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IWebhookQueue } from "@modules/webhooks/domain/provider/webhook-queue.interface";
import type { DeliveryWork } from "@modules/webhooks/domain/value-object/delivery-work";
import type { IJobQueue } from "@shared/provider";

export const WEBHOOK_RELAY_QUEUE = "webhook-relay";
export const WEBHOOK_DELIVER_QUEUE = "webhook-deliver";

export interface WebhookRelayJob {
  deviceId: string;
}

export const deliveryKey = ({ deviceId, hook }: DeliveryWork): string =>
  `${deviceId}/${hook}`;

@injectable()
export class JobWebhookQueue implements IWebhookQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  relay(deviceId: string, runAt?: Date): Promise<void> {
    const job: WebhookRelayJob = { deviceId };
    return this.queue.enqueue(WEBHOOK_RELAY_QUEUE, job, {
      key: deviceId,
      runAt,
    });
  }

  deliver(target: DeliveryWork, runAt?: Date): Promise<void> {
    const job: DeliveryWork = { deviceId: target.deviceId, hook: target.hook };
    return this.queue.enqueue(WEBHOOK_DELIVER_QUEUE, job, {
      key: deliveryKey(target),
      runAt,
    });
  }
}
