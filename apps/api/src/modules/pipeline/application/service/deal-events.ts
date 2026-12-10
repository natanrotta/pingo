import type { AssigneeDTO } from "@pingo/shared-types";
import {
  type AssigneeTarget,
  type ChangeOrigin,
  isSelfAssignment,
} from "@modules/ai-actions/domain/value-object/actor";
import type { Deal } from "@modules/pipeline/domain/entity/deal.entity";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type { NewCrmEvent } from "./crm-event-recorder";

/** The deal an event is about. */
type DealRef = Pick<Deal, "id" | "contactId">;

const base = (
  accountId: string,
  deal: DealRef,
  origin: ChangeOrigin,
  occurredAt: Date,
) => ({
  accountId,
  dealId: deal.id,
  contactId: deal.contactId,
  origin,
  occurredAt,
});

/** A stage that was deleted meanwhile has no name left. */
export const stageNameOf = (stages: PipelineStage[], id: string): string =>
  stages.find((stage) => stage.id === id)?.name ?? "";

export interface DealPlaceNames {
  pipelineId: string;
  pipelineName: string;
  stageId: string;
  stageName: string;
}

export const dealCreatedEvent = (
  accountId: string,
  deal: DealRef,
  place: DealPlaceNames,
  origin: ChangeOrigin,
  occurredAt: Date,
): NewCrmEvent => ({
  ...base(accountId, deal, origin, occurredAt),
  type: "deal_created",
  payload: place,
});

/**
 * What a move or a change of status did, read from the deal before and after:
 * won, lost (with the reason of the moment), open again, or another stage.
 * Null when neither the status nor the stage changed (a new order, another
 * reason).
 */
export function dealChangeEvent(
  accountId: string,
  before: Deal,
  after: Deal,
  stages: PipelineStage[],
  origin: ChangeOrigin,
  occurredAt: Date,
): NewCrmEvent | null {
  const common = base(accountId, after, origin, occurredAt);
  if (after.status !== before.status) {
    if (after.status === "WON") return { ...common, type: "won", payload: {} };
    if (after.status === "LOST") {
      return { ...common, type: "lost", payload: { reason: after.lostReason } };
    }
    return {
      ...common,
      type: "reopened",
      payload: {
        stageId: after.stageId,
        stageName: stageNameOf(stages, after.stageId),
      },
    };
  }
  if (after.stageId === before.stageId) return null;
  return {
    ...common,
    type: "stage_moved",
    payload: {
      fromStageId: before.stageId,
      fromStageName: stageNameOf(stages, before.stageId),
      toStageId: after.stageId,
      toStageName: stageNameOf(stages, after.stageId),
    },
  };
}

export const dealRemovedEvent = (
  accountId: string,
  deal: DealRef,
  names: { pipelineName: string; stageName: string },
  origin: ChangeOrigin,
  occurredAt: Date,
): NewCrmEvent => ({
  ...base(accountId, deal, origin, occurredAt),
  type: "removed",
  payload: names,
});

/** What the history keeps of who a deal was with: the name of the moment.
 *  The user's illustration is read live, so it is not copied. */
const snapshotOf = (assignee: AssigneeDTO | null): AssigneeDTO | null =>
  assignee?.type === "user"
    ? { type: "user", id: assignee.id, name: assignee.name }
    : assignee;

/** `assigned` when the author took it for itself, else `passed_on`. */
export function dealAssignedEvent(
  accountId: string,
  deal: DealRef,
  target: AssigneeTarget,
  change: { to: AssigneeDTO | null; from: AssigneeDTO | null },
  origin: ChangeOrigin,
  occurredAt: Date,
): NewCrmEvent {
  const common = base(accountId, deal, origin, occurredAt);
  const to = snapshotOf(change.to);
  const from = snapshotOf(change.from);
  return to && isSelfAssignment(origin.actor, target)
    ? { ...common, type: "assigned", payload: { to, from } }
    : { ...common, type: "passed_on", payload: { to, from } };
}
