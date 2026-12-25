import type { IAccountEventRelayRepository } from "@modules/webhooks/domain/repository/account-event-relay-repository.interface";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";

export const mockAccountWebhooksRepository = () => ({
  list: vi.fn<IAccountWebhooksRepository["list"]>().mockResolvedValue([]),
  findById: vi
    .fn<IAccountWebhooksRepository["findById"]>()
    .mockResolvedValue(null),
  create: vi.fn<IAccountWebhooksRepository["create"]>(),
  update: vi.fn<IAccountWebhooksRepository["update"]>().mockResolvedValue(null),
  delete: vi
    .fn<IAccountWebhooksRepository["delete"]>()
    .mockResolvedValue(false),
  listListening: vi
    .fn<IAccountWebhooksRepository["listListening"]>()
    .mockResolvedValue([]),
  recordDelivered: vi
    .fn<IAccountWebhooksRepository["recordDelivered"]>()
    .mockResolvedValue(undefined),
  recordDead: vi
    .fn<IAccountWebhooksRepository["recordDead"]>()
    .mockResolvedValue(null),
  listAdmins: vi
    .fn<IAccountWebhooksRepository["listAdmins"]>()
    .mockResolvedValue([]),
});

export const mockEventDeliveryQueue = () => ({
  relay: vi.fn(async (_accountId: string, _runAt?: Date) => undefined),
  deliver: vi.fn(async (_work: object, _runAt?: Date) => undefined),
});

/** Whose the events are; nobody's until a spec says so. */
export const mockAudience = () => ({
  holdersOf: vi
    .fn<IAccountEventRelayRepository["holdersOf"]>()
    .mockResolvedValue([]),
  devicesOf: vi
    .fn<IAccountEventRelayRepository["devicesOf"]>()
    .mockResolvedValue(new Map()),
  askersOf: vi
    .fn<IAccountEventRelayRepository["askersOf"]>()
    .mockResolvedValue(new Map()),
});
