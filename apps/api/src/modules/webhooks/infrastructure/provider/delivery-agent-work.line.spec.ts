import { mockEventDeliveryQueue } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { DeliveryAgentWorkLine } from "./delivery-agent-work.line";

it("asks for the line of the subject, as every delivery is", async () => {
  const queue = mockEventDeliveryQueue();
  await new DeliveryAgentWorkLine(queue).deliver(
    { accountId: "a", agentId: "g" },
    "deal:1",
  );
  expect(queue.deliver).toHaveBeenCalledExactlyOnceWith({
    accountId: "a",
    agentId: "g",
    subject: "deal:1",
  });
});
