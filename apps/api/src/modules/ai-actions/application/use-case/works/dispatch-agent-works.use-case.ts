import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { AgentQueuePlanner } from "@modules/ai-actions/application/service/agent-queue-planner";
import { AgentWorkMessages } from "@modules/ai-actions/application/service/agent-work-messages";
import type { IAgentWorkLine } from "@modules/ai-actions/domain/provider/agent-work-line.interface";
import type {
  AgentQueueRef,
  IAgentWorksRepository,
} from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { workLine } from "@modules/ai-actions/domain/value-object/agent-dispatch";

const MAX_ROUNDS = 5;
/** Then the agent goes to the end of the line. */
const NEXT_TURN_MS = 1000;

/**
 * Sends to an agent's URL what of its queue is due and fits. An agent with no
 * URL takes its works itself (`work_next`), and one that takes nothing now
 * keeps them for the sweep to put away.
 */
@injectable()
export class DispatchAgentWorksUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AgentWorkLine)
    private readonly line: IAgentWorkLine,
    @inject(AgentQueuePlanner)
    private readonly planner: AgentQueuePlanner,
    @inject(AgentWorkMessages)
    private readonly messages: AgentWorkMessages,
  ) {}

  /** When the queue has to be looked at again; null when what changes it asks
   *  for it: a new event, or a work that comes back. */
  async execute(queue: AgentQueueRef): Promise<Date | null> {
    const agent = await this.agents.findById(queue.accountId, queue.agentId);
    if (!agent?.responseWebhookUrl) return null;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const plan = await this.planner.plan(agent);
      if (!plan) return null;
      let changed = false;
      for (const work of plan.give) {
        const message = await this.messages.of(queue, work, plan.modules);
        if (await this.works.send(queue, work, message)) {
          await this.line.deliver(queue, workLine(work.subject));
        } else {
          changed = true;
        }
      }
      // One got a new event after it was read: it is read again, with it.
      if (!changed) return plan.nextAt;
    }
    return new Date(Date.now() + NEXT_TURN_MS);
  }
}
