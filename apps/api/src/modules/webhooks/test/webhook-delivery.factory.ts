import {
  type EventOf,
  WebhookDelivery,
  type WebhookDeliveryProps,
} from "@modules/webhooks/domain/entity/webhook-delivery.entity";
import type {
  AnyDeliveryWork,
  DeliveryWork,
} from "@modules/webhooks/domain/value-object/delivery-work";

let sequence = 0;

/** A delivery of a device, as the most of them. */
export function makeWebhookDelivery({
  deviceId = "device-1",
  hook = "onMessageStatus",
  ...overrides
}: Partial<
  Omit<WebhookDeliveryProps<DeliveryWork>, "work"> & DeliveryWork
> = {}) {
  return makeDelivery<DeliveryWork>(
    { deviceId, hook },
    {
      event: {
        eventId: `evt_${deviceId}_${sequence + 1}`,
        type: "message.status",
        deviceId,
        seq: sequence + 1,
        timestamp: "2025-01-01T00:00:00.000Z",
        data: { messageId: "m", status: "READ", reason: null },
      },
      ...overrides,
    },
  );
}

/** A delivery of any line. */
export function makeDelivery<Work extends AnyDeliveryWork>(
  work: Work,
  overrides: Partial<Omit<WebhookDeliveryProps<Work>, "work">> = {},
): WebhookDelivery<Work> {
  sequence += 1;
  return new WebhookDelivery<Work>({
    id: `delivery-${sequence}`,
    work,
    eventType: "message.status",
    event: { eventId: `evt_${sequence}` } as unknown as EventOf<Work>,
    attempts: 1,
    nextAttemptAt: new Date("2025-01-01T00:01:00Z"),
    lastStatusCode: null,
    lastError: null,
    createdAt: new Date("2025-01-01"),
    ...overrides,
  });
}
