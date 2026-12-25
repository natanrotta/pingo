import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentWebhookOutbox } from "@modules/ai-actions/domain/provider/agent-webhook-outbox.interface";
import type { IEventDeliveryQueue } from "@modules/webhooks/domain/provider/event-delivery-queue.interface";
import type { IWebhookSender } from "@modules/webhooks/domain/provider/webhook-sender.interface";
import type { IWebhookQueue } from "@modules/webhooks/domain/provider/webhook-queue.interface";
import type { IAccountEventRelayRepository } from "@modules/webhooks/domain/repository/account-event-relay-repository.interface";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import { DeliveryAgentWebhookOutbox } from "@modules/webhooks/infrastructure/provider/delivery-agent-webhook.outbox";
import { HttpWebhookSender } from "@modules/webhooks/infrastructure/provider/http-webhook-sender";
import { JobEventDeliveryQueue } from "@modules/webhooks/infrastructure/provider/job-event-delivery-queue.provider";
import { JobWebhookQueue } from "@modules/webhooks/infrastructure/provider/job-webhook-queue.provider";
import { PrismaAccountEventRelayRepository } from "@modules/webhooks/infrastructure/repository/prisma-account-event-relay.repository";
import { PrismaAccountWebhooksRepository } from "@modules/webhooks/infrastructure/repository/prisma-account-webhooks.repository";
import { PrismaWebhookDeliveriesRepository } from "@modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository";

export function registerWebhooksModule(container: DependencyContainer): void {
  container.registerSingleton<IWebhookSender>(
    DI_TOKENS.WebhookSender,
    HttpWebhookSender,
  );
  container.registerSingleton<IWebhookDeliveriesRepository>(
    DI_TOKENS.WebhookDeliveriesRepository,
    PrismaWebhookDeliveriesRepository,
  );
  container.registerSingleton<IWebhookQueue>(
    DI_TOKENS.WebhookQueue,
    JobWebhookQueue,
  );
  container.registerSingleton<IAccountWebhooksRepository>(
    DI_TOKENS.AccountWebhooksRepository,
    PrismaAccountWebhooksRepository,
  );
  container.registerSingleton<IAccountEventRelayRepository>(
    DI_TOKENS.AccountEventRelayRepository,
    PrismaAccountEventRelayRepository,
  );
  container.registerSingleton<IEventDeliveryQueue>(
    DI_TOKENS.EventDeliveryQueue,
    JobEventDeliveryQueue,
  );
  container.registerSingleton<IAgentWebhookOutbox>(
    DI_TOKENS.AgentWebhookOutbox,
    DeliveryAgentWebhookOutbox,
  );
}
