import { inject, injectable } from "tsyringe";
import type { PlatformFeature } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import {
  type DispatchPlan,
  planDispatch,
} from "@modules/ai-actions/domain/value-object/agent-dispatch";
import type { AppConfig } from "@shared/provider/app-config.interface";

/** The plan, and whose modules it was made with: the body shows no more. */
export interface AgentQueuePlan extends DispatchPlan {
  modules: readonly PlatformFeature[];
}

/** What of its queue an agent may have now, whoever gives it: the webhook or
 *  the agent itself. What the brake stops is held here, and the sweep tells
 *  of it (`AgentQueueNotifier.loops`). */
@injectable()
export class AgentQueuePlanner {
  constructor(
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AppConfig)
    private readonly config: AppConfig,
  ) {}

  /** Null when the agent takes nothing now. `modules` are of who asks; without
   *  it, of the account. */
  async plan(
    agent: Agent,
    modules?: readonly PlatformFeature[],
  ): Promise<AgentQueuePlan | null> {
    const queue = { accountId: agent.accountId, agentId: agent.id };
    const now = new Date();
    const state = await this.works.state(queue, now, modules);
    if (!state) return null;
    const plan = planDispatch(
      state,
      {
        parallel: this.config.AGENT_QUEUE_PARALLEL,
        brake: this.config.AGENT_QUEUE_BRAKE_PER_HOUR,
      },
      now,
    );
    if (plan.hold.length > 0) await this.works.hold(queue, plan.hold);
    return { ...plan, modules: state.modules };
  }
}
