import { mockWebhookDeliveriesRepository } from "@modules/webhooks/test/mock-webhook-deliveries.repository";
import { ListEventOperationsUseCase } from "./list-event-operations.use-case";
it("uses the authenticated tenant for operations", async () => {
  const repo = mockWebhookDeliveriesRepository();
  await new ListEventOperationsUseCase(repo).execute("mine", {
    view: "queue",
    eventId: "evt",
  });
  expect(repo.operations).toHaveBeenCalledWith("mine", {
    view: "queue",
    eventId: "evt",
  });
});
