import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import {
  DispatchAgentWorksUseCase,
  SweepAgentWorksUseCase,
} from "@modules/ai-actions/application/use-case/works";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import type { AgentQueueRef } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import { AGENT_DISPATCH_QUEUE } from "@modules/ai-actions/infrastructure/provider/job-agent-queue.provider";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const AGENT_SWEEP_QUEUE = "agent-work-sweep";
/** Every minute, once for all the processes. */
export const AGENT_SWEEP_CRON = "* * * * *";
/** Agents whose queue is looked at at once by each process. */
export const AGENT_DISPATCH_CONCURRENCY = 8;

export interface AgentDispatchJobDeps {
  dispatch: Pick<DispatchAgentWorksUseCase, "execute">;
  jobs: IAgentQueueJobs;
  logger: Pick<ILoggerProvider, "error">;
}

/** The `agent-dispatch` job: what is due in the queue of one agent, and again
 *  when the next work is. */
export async function runAgentDispatch(
  queue: AgentQueueRef,
  { dispatch, jobs, logger }: AgentDispatchJobDeps,
): Promise<void> {
  await runOrAskAgain(
    async () => {
      const next = await dispatch.execute(queue);
      if (next) await jobs.dispatch(queue, next);
    },
    (runAt) => jobs.dispatch(queue, runAt),
    (error) =>
      logger.error(
        {
          job: AGENT_DISPATCH_QUEUE,
          agentId: queue.agentId,
          error: error instanceof Error ? error.name : "unknown",
        },
        "the queue of an agent was not looked at",
      ),
  );
}

export async function startAgentWorkJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const deps: AgentDispatchJobDeps = {
    dispatch: container.resolve(DispatchAgentWorksUseCase),
    jobs: container.resolve<IAgentQueueJobs>(DI_TOKENS.AgentQueueJobs),
    logger,
  };
  const sweep = container.resolve(SweepAgentWorksUseCase);
  await workers.work<AgentQueueRef>(
    AGENT_DISPATCH_QUEUE,
    { concurrency: AGENT_DISPATCH_CONCURRENCY },
    (job) => runAgentDispatch(job, deps),
  );
  await workers.work(AGENT_SWEEP_QUEUE, { concurrency: 1 }, () =>
    sweep.execute(),
  );
  await workers.schedule(AGENT_SWEEP_QUEUE, AGENT_SWEEP_CRON);
}
