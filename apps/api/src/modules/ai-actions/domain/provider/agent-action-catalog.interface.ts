import type { AiActionKind } from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";

export interface ApprovedActionCall {
  accountId: string;
  agentId: string;
  kind: AiActionKind;
  /** Exactly what the agent sent when it asked. */
  args: unknown;
  origin: ChangeOrigin;
  /** When the agent asked: the user may answer days later. */
  requestedAt: Date;
}

/**
 * The actions an agent can ask for, as the code that performs them. Ações da
 * IA knows only their keys; the tools live where the MCP is (`public-api`).
 */
export interface IAgentActionCatalog {
  /**
   * Runs what an approval froze. The arguments are validated again and
   * everything they point to is read again: what the user approved may have
   * changed or gone since.
   */
  runApproved(call: ApprovedActionCall): Promise<unknown>;
}
