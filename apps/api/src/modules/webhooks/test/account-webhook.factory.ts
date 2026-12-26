import {
  AccountWebhook,
  type AccountWebhookProps,
} from "@modules/webhooks/domain/entity/account-webhook.entity";

export const makeAccountWebhook = (
  props: Partial<AccountWebhookProps> = {},
): AccountWebhook =>
  new AccountWebhook({
    id: "webhook-1",
    accountId: "account-1",
    url: "https://e.com/hook",
    sealedSecret: "sealed",
    eventTypes: ["deal.won"],
    pipelineIds: [],
    listensSince: new Date("2026-01-01T00:00:00Z"),
    paused: null,
    failed: 0,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...props,
  });
