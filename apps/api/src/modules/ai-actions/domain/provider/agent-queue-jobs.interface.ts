import type { AgentQueueRef } from "../repository/agent-works-repository.interface";

/** Asks for the queue of an agent to be looked at. */
export interface IAgentQueueJobs {
  /** Now, or then; the earliest of the two that were asked for. */
  dispatch(queue: AgentQueueRef, runAt?: Date): Promise<void>;
}
