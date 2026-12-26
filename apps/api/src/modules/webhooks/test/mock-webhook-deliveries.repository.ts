import type { WebhookDelivery } from "@modules/webhooks/domain/entity/webhook-delivery.entity";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";

/** How the deliveries are claimed lives in SQL, so specs only script its answers. */
export const mockWebhookDeliveriesRepository = () => ({
  canPost: vi
    .fn<IWebhookDeliveriesRepository["canPost"]>()
    .mockResolvedValue(true),
  operations: vi.fn<IWebhookDeliveriesRepository["operations"]>(),
  listDead: vi.fn<IWebhookDeliveriesRepository["listDead"]>(),
  resend: vi.fn<IWebhookDeliveriesRepository["resend"]>(),
  listDeadOfWebhook: vi.fn<IWebhookDeliveriesRepository["listDeadOfWebhook"]>(),
  resendOfWebhook: vi.fn<IWebhookDeliveriesRepository["resendOfWebhook"]>(),
  pendingLines: vi
    .fn<IWebhookDeliveriesRepository["pendingLines"]>()
    .mockResolvedValue([]),
  findStream: vi.fn<IWebhookDeliveriesRepository["findStream"]>(),
  pendingStreams: vi
    .fn<IWebhookDeliveriesRepository["pendingStreams"]>()
    .mockResolvedValue([]),
  fanOut: vi
    .fn<IWebhookDeliveriesRepository["fanOut"]>()
    .mockResolvedValue(true),
  // `any`: the port answers with a delivery of the line it was asked for.
  claimNext: vi
    .fn<
      (
        ...args: Parameters<IWebhookDeliveriesRepository["claimNext"]>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ) => Promise<WebhookDelivery<any> | null>
    >()
    .mockResolvedValue(null),
  nextAttemptAt: vi
    .fn<IWebhookDeliveriesRepository["nextAttemptAt"]>()
    .mockResolvedValue(null),
  pendingTargets: vi
    .fn<IWebhookDeliveriesRepository["pendingTargets"]>()
    .mockResolvedValue([]),
  markDelivered: vi
    .fn<IWebhookDeliveriesRepository["markDelivered"]>()
    .mockResolvedValue(true),
  markFailed: vi
    .fn<IWebhookDeliveriesRepository["markFailed"]>()
    .mockResolvedValue(true),
  purge: vi.fn<IWebhookDeliveriesRepository["purge"]>(),
});
