import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentWebhookOutbox } from "@modules/ai-actions/domain/provider/agent-webhook-outbox.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";

/**
 * Tells the agent that asked what the user decided and how it ended
 * (`action.decided`, D37): one signed POST to the agent's own URL, set in the
 * dashboard and never by the model. An agent with no URL gets nothing and
 * reads the action instead.
 */
@injectable()
export class QueueActionWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWebhookOutbox)
    private readonly outbox: IAgentWebhookOutbox,
  ) {}

  async execute(accountId: string, actionId: string): Promise<void> {
    const found = await this.actions.findById(accountId, actionId);
    if (!found) return;
    const action = found.toJSON();
    const decision =
      action.status === "refused"
        ? "refused"
        : action.status === "approved" || action.status === "failed"
          ? "approved"
          : null;
    // Only what a person answered has a decision to tell.
    if (!decision || !action.decidedAt) return;

    const agent = await this.agents.findById(accountId, found.agentId);
    if (!agent?.responseWebhookUrl) return;

    await this.outbox.add({
      accountId,
      agentId: found.agentId,
      actionId,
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
  }
}
