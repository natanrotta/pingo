import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import type {
  AgentQueueRef,
  IAgentWorksRepository,
} from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import { agentWorkNotFound, agentWorkNotGiven } from "./agent-work-errors";

export interface FinishAgentWorkInput extends AgentQueueRef {
  workId: string;
  summary: string | null;
}

/** The agent says it finished a work, even late. Said twice, it is once. */
@injectable()
export class FinishAgentWorkUseCase {
  constructor(
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AgentQueueJobs)
    private readonly jobs: IAgentQueueJobs,
  ) {}

  async execute({
    accountId,
    agentId,
    workId,
    summary,
  }: FinishAgentWorkInput): Promise<void> {
    const queue = { accountId, agentId };
    if (!(await this.works.finish(queue, workId, summary))) {
      const work = await this.works.findById(queue, workId);
      if (!work) throw agentWorkNotFound();
      if (work.state !== "done") throw agentWorkNotGiven();
      return;
    }
    // What came about the same subject meanwhile may go now.
    await this.jobs.dispatch(queue);
  }
}
