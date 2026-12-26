import type { AssigneeDTO, EventLabelDTO } from "@pingo/shared-types";
import {
  assignedPayload,
  assigneeTarget,
} from "@modules/activity/domain/value-object/assignment";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { Deal } from "@modules/pipeline/domain/entity/deal.entity";
import type {
  DealTagRef,
  DealTagsChange,
  StalledDeal,
} from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";

/** The deal an event is about, as it is after it. */
type DealRef = Pick<Deal, "id" | "contactId" | "pipelineId" | "assignee">;

const base = (
  accountId: string,
  deal: DealRef,
  origin: ChangeOrigin,
  occurredAt: Date,
) => ({
  accountId,
  dealId: deal.id,
  pipelineId: deal.pipelineId,
  contactId: deal.contactId,
  assignee: assigneeTarget(deal.assignee),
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
): NewAccountEvent => ({
  ...base(accountId, deal, origin, occurredAt),
  type: "deal.created",
  payload: place,
});

/** Won, or lost with the reason of the moment. */
export function dealClosedEvent(
  accountId: string,
  deal: Deal,
  origin: ChangeOrigin,
  occurredAt: Date,
): NewAccountEvent {
  const common = base(accountId, deal, origin, occurredAt);
  return deal.status === "WON"
    ? { ...common, type: "deal.won", payload: {} }
    : { ...common, type: "deal.lost", payload: { reason: deal.lostReason } };
}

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
): NewAccountEvent | null {
  const common = base(accountId, after, origin, occurredAt);
  if (after.status !== before.status) {
    if (!after.isOpen) {
      return dealClosedEvent(accountId, after, origin, occurredAt);
    }
    return {
      ...common,
      type: "deal.reopened",
      payload: {
        stageId: after.stageId,
        stageName: stageNameOf(stages, after.stageId),
      },
    };
  }
  if (after.stageId === before.stageId) return null;
  return {
    ...common,
    type: "deal.stage_moved",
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
): NewAccountEvent => ({
  ...base(accountId, deal, origin, occurredAt),
  type: "deal.removed",
  payload: names,
});

/** In the same stage for as long as its pipeline allows. */
export const dealStalledEvent = (
  { accountId, deal, ...stay }: StalledDeal,
  origin: ChangeOrigin,
  occurredAt: Date,
): NewAccountEvent => ({
  ...base(accountId, deal, origin, occurredAt),
  type: "deal.stalled",
  payload: { ...stay, stageEnteredAt: stay.stageEnteredAt.toISOString() },
});

/** Only which note: its text is read in the deal. */
export const dealNoteAddedEvent = (
  accountId: string,
  deal: DealRef,
  noteId: string,
  origin: ChangeOrigin,
  occurredAt: Date,
): NewAccountEvent => ({
  ...base(accountId, deal, origin, occurredAt),
  type: "deal.note_added",
  payload: { noteId },
});

/** Its own value, when it changed. */
export function dealUpdatedEvent(
  accountId: string,
  deal: Deal,
  valueBefore: number | null,
  origin: ChangeOrigin,
): NewAccountEvent[] {
  if (deal.valueCents === valueBefore) return [];
  return [
    {
      ...base(accountId, deal, origin, new Date()),
      type: "deal.updated",
      payload: { valueCents: { from: valueBefore, to: deal.valueCents } },
    },
  ];
}

const labelsOf = (tags: DealTagRef[]): EventLabelDTO[] =>
  tags.map(({ id, label }) => ({ id, label }));

/** One event for the tags it got, one for the ones it lost. */
export function dealTagsEvents(
  accountId: string,
  { deal, added, removed }: DealTagsChange,
  origin: ChangeOrigin,
): NewAccountEvent[] {
  const common = base(accountId, deal, origin, new Date());
  const tagged = { type: "deal.tagged", tags: added } as const;
  const untagged = { type: "deal.untagged", tags: removed } as const;
  return [tagged, untagged]
    .filter(({ tags }) => tags.length > 0)
    .map(({ type, tags }) => ({
      ...common,
      type,
      payload: { tags: labelsOf(tags) },
    }));
}

/** It went to somebody, or to nobody: `taken` when the author took it. */
export const dealAssignedEvent = (
  accountId: string,
  deal: DealRef,
  from: AssigneeDTO | null,
  origin: ChangeOrigin,
  occurredAt: Date,
): NewAccountEvent => ({
  ...base(accountId, deal, origin, occurredAt),
  type: "deal.assigned",
  payload: assignedPayload(origin.actor, deal.assignee, from),
});
