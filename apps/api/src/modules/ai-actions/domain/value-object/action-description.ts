import type { AiActionBodyDTO, AiActionTargetType } from "@pingo/shared-types";

/**
 * What an action is about, written by the server from its arguments before it
 * runs: the line of the history, and what the user reads to approve it.
 */
export interface ActionDescription {
  title: string;
  summary?: string | null;
  target?: { type: AiActionTargetType; label: string } | null;
  /** The agent must be (or become) the assignee of these to act on them. */
  chatId?: string | null;
  dealId?: string | null;
  contactId?: string | null;
  campaignId?: string | null;
  pipelineId?: string | null;
  body?: AiActionBodyDTO | null;
  /** How many things one call changes: over the mass limit it asks first. */
  itemCount?: number;
}

/** Above this many items in one call, a direct action asks for approval. */
export const MASS_ACTION_LIMIT = 50;
