import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { agentWebhookSecretContext } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IActionWebhookSender } from "@modules/ai-actions/domain/provider/action-webhook-sender.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";

/** Attempts of one delivery before it is given up. */
export const ACTION_WEBHOOK_MAX_ATTEMPTS = 6;

export interface DeliverActionWebhookInput {
  accountId: string;
  actionId: string;
  /** Attempts that failed before this one. */
  failures: number;
}

/** `retry`: ask again later. Anything else is final. */
export type ActionWebhookOutcome = "sent" | "skipped" | "failed" | "retry";

/**
 * Tells the agent that asked what the user decided and how it ended
 * (`action.decided`, D37): one signed POST to the agent's own URL, set in the
 * dashboard and never by the model. An agent with no URL gets nothing and
 * reads the action instead. The history of the action says whether it went.
 */
@injectable()
export class DeliverActionWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.ActionWebhookSender)
    private readonly sender: IActionWebhookSender,
  ) {}

  async execute({
    accountId,
    actionId,
    failures,
  }: DeliverActionWebhookInput): Promise<ActionWebhookOutcome> {
    const found = await this.actions.findById(accountId, actionId);
    if (!found) return "skipped";
    const action = found.toJSON();
    const decision =
      action.status === "refused"
        ? "refused"
        : action.status === "approved" || action.status === "failed"
          ? "approved"
          : null;
    // Only what a person answered has a decision to tell.
    if (!decision || !action.decidedAt) return "skipped";

    const agent = await this.agents.findById(accountId, found.agentId);
    const url = agent && !agent.isDeleted ? agent.responseWebhookUrl : null;
    if (!url) return "skipped";
    const sealed = await this.agents.findWebhookSecret(accountId, agent!.id);
    const secret =
      sealed && this.cipher.open(agentWebhookSecretContext(agent!.id), sealed);
    if (!secret) return "skipped";

    const sent = await this.sender.send({
      url,
      secret,
      event: {
        // The same on every attempt: the receiver tells a repeat by it.
        eventId: `${actionId}:decided`,
        type: "action.decided",
        timestamp: action.decidedAt,
        data: {
          actionId,
          actionType: action.kind,
          agentId: found.agentId,
          decision,
          decidedVia: action.decidedVia,
          result:
            decision === "refused"
              ? null
              : action.status === "failed"
                ? "failed"
                : "executed",
          error: action.status === "failed" ? action.error : null,
          chatId: action.chatId,
          dealId: action.dealId,
          contactId: action.contactId,
          campaignId: action.campaignId,
          pipelineId: action.pipelineId,
          occurredAt: action.decidedAt,
        },
      },
    });
    if (sent.ok) {
      await this.actions.addEvent(accountId, actionId, "webhook_sent");
      return "sent";
    }
    if (sent.retryable && failures + 1 < ACTION_WEBHOOK_MAX_ATTEMPTS) {
      return "retry";
    }
    await this.actions.addEvent(accountId, actionId, "webhook_failed", {
      error: sent.error,
      attempts: failures + 1,
    });
    return "failed";
  }
}
