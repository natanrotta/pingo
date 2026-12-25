import { mockEventDeliveryQueue } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { mockWebhookDeliveriesRepository } from "@modules/webhooks/test/mock-webhook-deliveries.repository";
import { DeliveryAgentWebhookOutbox } from "./delivery-agent-webhook.outbox";

describe("DeliveryAgentWebhookOutbox", () => {
  it("saves what is owed on the action's own line, then asks for it", async () => {
    const deliveries = mockWebhookDeliveriesRepository();
    const queue = mockEventDeliveryQueue();
    const event = { eventId: "action-1:decided", type: "action.decided" };
    await new DeliveryAgentWebhookOutbox(deliveries, queue).add({
      accountId: "a",
      agentId: "g",
      actionId: "action-1",
      event,
    });
    const work = { accountId: "a", agentId: "g", subject: "action:action-1" };
    expect(deliveries.addForAgent).toHaveBeenCalledExactlyOnceWith({
      work,
      event,
      eventType: "action.decided",
    });
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(work);
    expect(deliveries.addForAgent.mock.invocationCallOrder[0]).toBeLessThan(
      queue.deliver.mock.invocationCallOrder[0]!,
    );
  });
});
