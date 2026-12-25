import { inject, injectable } from "tsyringe";
import type { AgentWorkDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { agentNotFound } from "@modules/ai-actions/application/use-case/agents/agent-settings";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import type {
  AgentQueueRef,
  IAgentWorksRepository,
} from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { agentQueuePaused, agentWorkNotFound } from "./agent-work-errors";

export interface ResendAgentWorkInput extends AgentQueueRef {
  userId: string;
  workId: string;
}

/** Puts back in the queue a work that failed, got no answer or was put away,
 *  with the same id. One that is already going stays as it is. */
@injectable()
export class ResendAgentWorkUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AgentQueueJobs)
    private readonly jobs: IAgentQueueJobs,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    agentId,
    workId,
  }: ResendAgentWorkInput): Promise<AgentWorkDTO> {
    const queue = { accountId, agentId };
    const agent = await this.agents.findById(accountId, agentId);
    if (!agent) throw agentNotFound();
    if (!(await this.works.findById(queue, workId))) throw agentWorkNotFound();
    // It would be put away again at once.
    if (!agent.takesWork) throw agentQueuePaused();
    if (await this.works.resend(queue, workId)) {
      this.logger.info(
        { accountId, userId, agentId, workId },
        "agent work queued again",
      );
      await this.jobs.dispatch(queue);
    }
    const work = await this.works.findById(queue, workId);
    if (!work) throw agentWorkNotFound();
    return work.toJSON();
  }
}
