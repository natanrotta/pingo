import type { CrmEventSource } from "@pingo/shared-types";

/**
 * Who did something to a chat or a deal: the account's user, an agent of the
 * account, or nobody in particular (Pingo itself, a contact, an import).
 */
export type Actor =
  { type: "user"; userId: string } | { type: "agent"; agentId: string } | null;

/** Who a chat or a deal is given to; `null` leaves it with nobody. */
export type AssigneeTarget =
  { type: "user"; userId: string } | { type: "agent"; agentId: string } | null;

/** The author of a change and the surface it came through. */
export interface ChangeOrigin {
  actor: Actor;
  source: CrmEventSource;
  /** The agent's action the change is part of: its history lines open it. */
  aiActionId?: string;
}

/** A change made by Pingo itself, with no author. */
export const SYSTEM_ORIGIN: ChangeOrigin = { actor: null, source: "system" };

export const userOrigin = (
  userId: string,
  source: CrmEventSource = "dashboard",
): ChangeOrigin => ({ actor: { type: "user", userId }, source });

export const agentOrigin = (agentId: string): ChangeOrigin => ({
  actor: { type: "agent", agentId },
  source: "mcp",
});

/** True when the target is the actor itself: it took the work, nobody passed it. */
export function isSelfAssignment(
  actor: Actor,
  target: AssigneeTarget,
): boolean {
  if (!actor || !target || actor.type !== target.type) return false;
  return actor.type === "user"
    ? actor.userId === (target as { userId: string }).userId
    : actor.agentId === (target as { agentId: string }).agentId;
}
