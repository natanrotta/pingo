import type {
  AiActionKindOrHandoff,
  AiActionStatus,
  AiActionVia,
} from "@pingo/shared-types";
import type { AccountEventFact } from "@modules/activity/domain/entity/account-event.entity";
import {
  agentOrigin,
  type ChangeOrigin,
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";

interface LoggedAction {
  id: string;
  agentId: string;
  kind: AiActionKindOrHandoff;
  title: string;
}

/** What happened to it: its new status and, for an answer, whose it was. */
interface ActionChange {
  status: AiActionStatus;
  decidedVia?: AiActionVia | undefined;
  decidedByUserId?: string | null | undefined;
  /** Of an answer that asks the agent to change it. */
  decisionReason?: string | undefined;
  /** Who gave it up, of one that nobody answered. */
  origin?: ChangeOrigin | undefined;
}

/**
 * What the account's log keeps of an agent's action: that it asked, how the
 * request ended, a failure. Null for one that runs or ran (the change it made
 * is there), that stopped midway, or that the policy refused.
 */
export function actionLogFact(
  { id, agentId, kind, title }: LoggedAction,
  change: ActionChange,
): (AccountEventFact & { origin: ChangeOrigin }) | null {
  const byAgent = { ...agentOrigin(agentId), aiActionId: id };
  if (change.status === "failed") {
    return {
      type: "action.failed",
      payload: { kind, title },
      origin: byAgent,
    };
  }
  if (change.status === "pending") {
    return {
      type: "action.requested",
      payload: { kind, title },
      origin: byAgent,
    };
  }
  if (change.status === "handoff_open") {
    return { type: "handoff.opened", payload: { title }, origin: byAgent };
  }
  const via = change.decidedVia ?? null;
  const origin = {
    ...(via && change.decidedByUserId
      ? userOrigin(change.decidedByUserId, via)
      : (change.origin ?? SYSTEM_ORIGIN)),
    aiActionId: id,
  };
  if (change.status === "handoff_closed") {
    return { type: "handoff.closed", payload: { title }, origin };
  }
  if (change.status === "expired" || change.status === "cancelled") {
    return {
      type: "action.decided",
      payload: { kind, outcome: change.status, via: null },
      origin,
    };
  }
  if (!via) return null;
  if (change.status === "handoff_assumed") {
    return { type: "handoff.assumed", payload: { via }, origin };
  }
  if (change.status !== "approved" && change.status !== "refused") return null;
  return {
    type: "action.decided",
    payload: {
      kind,
      outcome: change.status,
      via,
      ...(change.decisionReason && { adjust: true }),
    },
    origin,
  };
}
