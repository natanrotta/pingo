import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import type { AgentQueueRef } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IJobQueue } from "@shared/provider/job-queue.interface";

export const AGENT_DISPATCH_QUEUE = "agent-dispatch";

/** One job per agent. Asked with no time it is for now, and brings forward the
 *  one that waits for a work to be due. */
@injectable()
export class JobAgentQueueJobs implements IAgentQueueJobs {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  dispatch(
    { accountId, agentId }: AgentQueueRef,
    runAt = new Date(),
  ): Promise<void> {
    return this.queue.enqueue(
      AGENT_DISPATCH_QUEUE,
      { accountId, agentId },
      { key: agentId, runAt },
    );
  }
}
