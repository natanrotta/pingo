import type {
  AiActionKindOrHandoff,
  AiActionStatus,
  AiActionVia,
} from "@pingo/shared-types";
import type { AccountEventFact } from "@modules/activity/domain/entity/account-event.entity";
import {
  agentOrigin,
  type ChangeOrigin,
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
}

/**
 * What the account's log keeps of an agent's action: that it asked, the
 * answer, a failure. Null for one that ran (the change it made is there) and
 * for one the policy refused.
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
  if (!change.decidedVia || !change.decidedByUserId) return null;
  const via = change.decidedVia;
  const origin = {
    ...userOrigin(change.decidedByUserId, via),
    aiActionId: id,
  };
  if (change.status === "handoff_assumed") {
    return { type: "handoff.assumed", payload: { via }, origin };
  }
  return change.status === "approved" || change.status === "refused"
    ? {
        type: "action.decided",
        payload: { kind, outcome: change.status, via },
        origin,
      }
    : null;
}
