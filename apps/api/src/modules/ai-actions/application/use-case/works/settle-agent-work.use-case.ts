import { inject, injectable } from "tsyringe";
import { ACCOUNT_WEBHOOK_MAX_DEAD_IN_A_ROW } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { AgentQueueNotifier } from "@modules/ai-actions/application/service/agent-queue-notifier";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import { NO_URL } from "@modules/ai-actions/domain/provider/agent-work-line.interface";
import type {
  AgentQueueRef,
  DeliveryFailure,
  IAgentWorksRepository,
  WorkOutcome,
} from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";

/** An agent that says when it finishes has this long to say it. */
export const ANSWER_MS = 30 * 60 * 1000;
/** HTTP: the address is not there any more, and will not be. */
const GONE = 410;

export interface SettleAgentWorkInput extends AgentQueueRef {
  workId: string;
  attempts: number;
  /** Null: its URL accepted it. */
  failure: DeliveryFailure | null;
}

/**
 * How a work ended in the line of the agent's URL. Accepted is done, or with
 * the agent until it says so. Too many given up in a row, or an address that
 * is gone, pause the queue: what waits in it is put away, and the ADMINs are
 * told.
 */
@injectable()
export class SettleAgentWorkUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AgentQueueJobs)
    private readonly jobs: IAgentQueueJobs,
    @inject(AgentQueueNotifier)
    private readonly notifier: AgentQueueNotifier,
  ) {}

  async execute({
    accountId,
    agentId,
    workId,
    attempts,
    failure,
  }: SettleAgentWorkInput): Promise<void> {
    const queue = { accountId, agentId };
    const agent = await this.agents.findById(accountId, agentId);
    const hasNoUrl = failure?.error === NO_URL;
    const outcome: WorkOutcome = failure
      ? hasNoUrl
        ? { state: "queued" }
        : { state: "failed", error: failure.error }
      : agent?.confirmsDone
        ? { state: "delivered", expiresAt: new Date(Date.now() + ANSWER_MS) }
        : { state: "done" };
    const settled = await this.works.settle(queue, workId, outcome, attempts);

    if (!failure) {
      await this.agents.recordAccepted(accountId, agentId);
      // The agent finished it meanwhile: the last attempt says nothing of it.
    } else if (settled && !hasNoUrl) {
      const max = ACCOUNT_WEBHOOK_MAX_DEAD_IN_A_ROW;
      const paused = await this.agents.recordDead(accountId, agentId, {
        gone: failure.statusCode === GONE,
        max,
      });
      if (paused) {
        await this.works.discard(queue, "paused");
        if (agent) await this.notifier.paused(agent, paused, max);
        return;
      }
    }
    await this.jobs.dispatch(queue);
  }
}
