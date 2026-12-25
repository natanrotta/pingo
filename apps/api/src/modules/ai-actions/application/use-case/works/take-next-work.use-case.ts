import { inject, injectable } from "tsyringe";
import type { AgentQueueMessage, PlatformFeature } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { AgentQueuePlanner } from "@modules/ai-actions/application/service/agent-queue-planner";
import { AgentWorkMessages } from "@modules/ai-actions/application/service/agent-work-messages";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";

/** The agent has this long to finish what it took. */
export const RESERVED_MS = 10 * 60 * 1000;
const MAX_ROUNDS = 5;

export type NextWork =
  | { work: AgentQueueMessage; reservedUntil: Date }
  | { work: null; isPaused: boolean; nextAt: Date | null };

/** The next work of an agent, given to it for a while: with no `work_done`
 *  until then, it goes back to the queue. Only of what the modules of its
 *  connection read: the rest stays for one that reads it. */
@injectable()
export class TakeNextWorkUseCase {
  constructor(
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(AgentQueuePlanner)
    private readonly planner: AgentQueuePlanner,
    @inject(AgentWorkMessages)
    private readonly messages: AgentWorkMessages,
  ) {}

  async execute(
    agent: Agent,
    modules?: readonly PlatformFeature[],
  ): Promise<NextWork> {
    const queue = { accountId: agent.accountId, agentId: agent.id };
    let nextAt: Date | null = null;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const now = new Date();
      await this.works.expire(now, queue);
      const plan = await this.planner.plan(agent, modules);
      if (!plan) return { work: null, isPaused: true, nextAt: null };
      nextAt = plan.nextAt;
      const [work] = plan.give;
      if (!work) break;
      const message = await this.messages.of(queue, work, plan.modules);
      const reservedUntil = new Date(now.getTime() + RESERVED_MS);
      if (await this.works.take(queue, work, reservedUntil)) {
        return { work: message, reservedUntil };
      }
    }
    return { work: null, isPaused: false, nextAt };
  }
}
