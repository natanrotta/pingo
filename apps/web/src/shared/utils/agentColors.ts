import { AGENT_COLOR_COUNT } from "@pingo/shared-types";

/**
 * The token of an agent's colour (`agent.0` to `agent.8`), by the index the
 * API stores; an index out of the palette wraps around.
 */
export function agentColorToken(index: number): string {
  const safe = Number.isInteger(index) ? Math.abs(index) : 0;
  return `agent.${safe % AGENT_COLOR_COUNT}`;
}
