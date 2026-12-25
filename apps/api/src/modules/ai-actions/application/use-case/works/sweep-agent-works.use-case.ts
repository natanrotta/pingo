import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { AgentQueueNotifier } from "@modules/ai-actions/application/service/agent-queue-notifier";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import { SettleAgentWorkUseCase } from "./settle-agent-work.use-case";

/** Agents looked at by one sweep. */
const SWEEP_LIMIT = 10_000;
const UNSETTLED_LIMIT = 1000;
/** A delivery that ended a moment ago is still being settled by who made it. */
const UNSETTLED_AFTER_MS = 60 * 1000;

/** What only time changes in the queues: a work whose delivery ended and was
 *  not settled, one nobody finished, one nobody will take, one whose job was
 *  lost, and a loop the ADMINs were not told of. */
@injectable()
export class SweepAgentWorksUseCase {
  constructor(
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AgentQueueJobs)
    private readonly jobs: IAgentQueueJobs,
    @inject(SettleAgentWorkUseCase)
    private readonly settle: SettleAgentWorkUseCase,
    @inject(AgentQueueNotifier)
    private readonly notifier: AgentQueueNotifier,
  ) {}

  async execute(): Promise<void> {
    const now = new Date();
    const over = new Date(now.getTime() - UNSETTLED_AFTER_MS);
    for (const work of await this.works.listUnsettled(over, UNSETTLED_LIMIT)) {
      await this.settle.execute(work);
    }
    await this.works.expire(now);
    await this.works.discardStale(now);
    for (const queue of await this.works.withWork(now, SWEEP_LIMIT)) {
      await this.jobs.dispatch(queue);
    }
    await this.notifier.loops();
  }
}
