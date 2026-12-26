import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { SettleAgentWorkUseCase } from "@modules/ai-actions/application/use-case/works";
import { agentWebhookSecretContext } from "@modules/ai-actions/domain/entity/agent.entity";
import { NO_URL } from "@modules/ai-actions/domain/provider/agent-work-line.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import {
  type DeliveryOutcome,
  type Destination,
  LineDeliverer,
  mayBeSignedLater,
  type NoDestination,
} from "@modules/webhooks/application/service/line-deliverer";
import type {
  DeliveredEvent,
  WebhookDelivery,
} from "@modules/webhooks/domain/entity/webhook-delivery.entity";
import type {
  IWebhookSender,
  WebhookResult,
} from "@modules/webhooks/domain/provider/webhook-sender.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import {
  type AgentWork,
  actionOfSubject,
} from "@modules/webhooks/domain/value-object/delivery-work";
import type { AppConfig } from "@shared/provider/app-config.interface";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** The work a body carries. One queued before the queues existed has none. */
const workIdOf = (event: DeliveredEvent | null): string | null => {
  const data = event && "data" in event ? event.data : null;
  const workId =
    data && typeof data === "object" && "workId" in data ? data.workId : null;
  return typeof workId === "string" ? workId : null;
};

/** Sends to an agent's own URL the works that wait in one of its lines. How
 *  each ended goes to its queue, and to the history of the action it answers. */
@injectable()
export class DeliverAgentWebhooksUseCase extends LineDeliverer<AgentWork> {
  constructor(
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    deliveries: IWebhookDeliveriesRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(SettleAgentWorkUseCase)
    private readonly settle: SettleAgentWorkUseCase,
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
    if (!agent?.responseWebhookUrl) return NO_URL;
    const sealed = await this.agents.findWebhookSecret(accountId, agentId);
    if (!sealed) return NO_URL;
    const secret = this.cipher.open(agentWebhookSecretContext(agentId), sealed);
    return secret
      ? { url: agent.responseWebhookUrl, secret, receiverSecret: null }
      : "unreadable";
  }

  protected override mayPass(
    refusal: Extract<WebhookResult, { ok: false }>,
  ): boolean {
    return super.mayPass(refusal) || mayBeSignedLater(refusal);
  }

  protected override async settled(
    { work, event, attempts }: WebhookDelivery<AgentWork>,
    outcome: DeliveryOutcome,
  ): Promise<void> {
    const { accountId, agentId } = work;
    const workId = workIdOf(event);
    const failure = outcome.delivered
      ? null
      : {
          error: outcome.error,
          statusCode: outcome.statusCode,
        };
    if (workId) {
      await this.settle.execute({
        accountId,
        agentId,
        workId,
        attempts,
        failure,
      });
      // It did not fail: it waits for the agent to take it.
      if (failure?.error === NO_URL) return;
    }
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
