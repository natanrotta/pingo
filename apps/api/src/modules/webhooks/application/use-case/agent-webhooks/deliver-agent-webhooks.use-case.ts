import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { agentWebhookSecretContext } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import {
  type DeliveryOutcome,
  type Destination,
  LineDeliverer,
  type NoDestination,
} from "@modules/webhooks/application/service/line-deliverer";
import type { WebhookDelivery } from "@modules/webhooks/domain/entity/webhook-delivery.entity";
import type { IWebhookSender } from "@modules/webhooks/domain/provider/webhook-sender.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import {
  type AgentWork,
  actionOfSubject,
} from "@modules/webhooks/domain/value-object/delivery-work";
import type { AppConfig } from "@shared/provider/app-config.interface";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Sends what an agent is owed about one subject, in order, to its own URL.
 *  The history of an action says whether its answer went. */
@injectable()
export class DeliverAgentWebhooksUseCase extends LineDeliverer<AgentWork> {
  constructor(
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    deliveries: IWebhookDeliveriesRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.WebhookSender)
    sender: IWebhookSender,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.AppConfig)
    config: AppConfig,
    @inject(DI_TOKENS.LoggerProvider)
    logger: ILoggerProvider,
  ) {
    super(deliveries, sender, config, logger);
  }

  protected async destinationOf({
    accountId,
    agentId,
  }: AgentWork): Promise<Destination | NoDestination> {
    const agent = await this.agents.findById(accountId, agentId);
    if (!agent?.responseWebhookUrl) return "no_url";
    const sealed = await this.agents.findWebhookSecret(accountId, agentId);
    if (!sealed) return "no_url";
    const secret = this.cipher.open(agentWebhookSecretContext(agentId), sealed);
    return secret
      ? { url: agent.responseWebhookUrl, secret, receiverSecret: null }
      : "unreadable";
  }

  protected override async settled(
    { work, attempts }: WebhookDelivery<AgentWork>,
    outcome: DeliveryOutcome,
  ): Promise<void> {
    const actionId = actionOfSubject(work.subject);
    if (!actionId) return;
    if (outcome.delivered) {
      await this.actions.addEvent(work.accountId, actionId, "webhook_sent");
    } else {
      await this.actions.addEvent(work.accountId, actionId, "webhook_failed", {
        error: outcome.error,
        attempts,
      });
    }
  }
}
