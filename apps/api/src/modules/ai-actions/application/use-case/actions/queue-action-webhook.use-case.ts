import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { decisionOf } from "@modules/ai-actions/application/service/agent-work-messages";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";

/**
 * Puts in the queue of the agent that asked how its request ended
 * (`action.decided`, D37): it goes to the agent's own URL, set in the
 * dashboard and never by the model, or waits for the agent to take it. Not
 * told by the relay of the account's events, which hears of the decision
 * before the action ran.
 */
@injectable()
export class QueueActionWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AgentQueueJobs)
    private readonly jobs: IAgentQueueJobs,
  ) {}

  async execute(accountId: string, actionId: string): Promise<void> {
    const action = await this.actions.findById(accountId, actionId);
    // Only what a person answered, or nobody did in time, is told.
    if (!action || !decisionOf(action)) return;
    const { agentId } = action;
    const agent = await this.agents.findById(accountId, agentId);
    // A delayed job may run after the queue was resumed. Use the same
    // instant as the message, so a pause never replays a past decision.
    if (
      !agent?.isWokenBy("action.decided", action.decidedAt ?? action.expiresAt)
    )
      return;
    const queue = { accountId, agentId };
    await this.works.addAnswer(queue, actionId);
    await this.jobs.dispatch(queue);
  }
}
