import type { AgentQueueRef } from "../repository/agent-works-repository.interface";

/** What the line says of a work when the agent has no URL any more. */
export const NO_URL = "no_url";

/**
 * The line a work that was sent waits in (`workLine`), signed and POSTed to
 * the agent's own URL as every webhook is (HMAC, no internal address, no
 * redirect), again until it is accepted or given up. The delivery is saved
 * with the work: this only asks for it to go now.
 */
export interface IAgentWorkLine {
  deliver(queue: AgentQueueRef, line: string): Promise<void>;
}
