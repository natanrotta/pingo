import type { ContactDealDTO } from "@pingo/shared-types";
import type {
  AssigneeDTO,
  AssigneeFilter,
  AvatarRef,
  DealSort,
  DealStatus,
  TagColor,
} from "@pingo/shared-types";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import type { NewRecordFields } from "@modules/custom-fields/domain/value-object/custom-field-value";
import type { Deal } from "../entity/deal.entity";
import type { DealPagePosition } from "../value-object/deal-cursor";

export interface CreateDealData {
  pipelineId: string;
  /** The stage it starts in, never Concluído. A deal created won or lost is
   *  in Concluído and reopens here. */
  stageId: string;
  contactId: string;
  /** Tags of the account; the caller checks they are. */
  tagIds: string[];
  /** In cents; null or absent when not told. */
  valueCents?: number | null;
  /** Who it is with from the start; one no longer available (a member who
   *  left, an agent that is off) leaves it with nobody. */
  assignee?: AssigneeTarget;
  /** Created won or lost. */
  close?: { status: Exclude<DealStatus, "OPEN">; lostReason: string | null };
  /** Absent, it gets the templates that apply to every new deal. */
  customFields?: NewRecordFields | undefined;
}

/** A deal that has just become stalled, with the names of the moment. */
export interface StalledDeal {
  accountId: string;
  deal: Pick<Deal, "id" | "contactId" | "pipelineId" | "assignee">;
  stageId: string;
  stageName: string;
  stageEnteredAt: Date;
  stalledDays: number;
}

/** Set the value in cents, or clear it with null. */
export interface UpdateDealData {
  valueCents: number | null;
}

/** Where a dragged card was dropped, as the client saw the column. */
export interface DealPlace {
  stageId: string;
  beforeId?: string;
  afterId?: string;
}

/** The same for every column and for the counts. */
export interface DealFilter {
  search?: string;
  tagIds?: string[];
  /** Empty or absent: every status. */
  statuses?: DealStatus[];
  /** With any user, with nobody, or with one agent. */
  assignee?: AssigneeFilter;
  /** The deals of one contact. */
  contactId?: string;
  /** In their stage since this instant or before: the ones that stopped. */
  enteredBefore?: Date;
}

/** A deal an import made. */
export interface ImportedDeal {
  id: string;
  contactId: string;
}

/** A deal after `assign`: `from` is who had it, and `changed` is false when
 *  it was already with the target (nothing was written). */
export interface DealAssignment {
  deal: Deal;
  from: AssigneeDTO | null;
  changed: boolean;
}

export interface DealTagRef {
  id: string;
  label: string;
  color: TagColor;
}

/** A deal after its tags were written, and what changed in them. */
export interface DealTagsChange {
  deal: Deal;
  added: DealTagRef[];
  removed: DealTagRef[];
}

/** A deal as the board shows it: with its contact and both sets of tags. */
export interface DealCard {
  id: string;
  pipelineId: string;
  stageId: string;
  status: DealStatus;
  stageEnteredAt: Date;
  lostReason: string | null;
  closedAt: Date | null;
  valueCents: number | null;
  createdAt: Date;
  contact: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    avatarRef: AvatarRef;
  };
  contactTags: DealTagRef[];
  dealTags: DealTagRef[];
  assignee: AssigneeDTO | null;
}

export interface DealColumnQuery {
  pipelineId: string;
  /** Absent: every stage of the pipeline, in one list. */
  stageId?: string;
  filter: DealFilter;
  sort: DealSort;
  after?: DealPagePosition;
  limit: number;
}

export interface DealColumnPage {
  cards: DealCard[];
  next: DealPagePosition | null;
}

/** How many deals match the filter, per stage and per status. */
export interface DealBoardCounts {
  byStage: Map<string, number>;
  open: number;
  won: number;
  lost: number;
}

/** Deals and what they are worth together; a deal with no value adds 0. */
export interface DealTotals {
  deals: number;
  valueCents: number;
}

/** The numbers of a pipeline report, by the ids of pipeline and stage. */
export interface DealsReport {
  /** The open deals as they are now, whatever the period. */
  open: ({ pipelineId: string; stageId: string } & DealTotals)[];
  /** The deals that are won or lost now and closed in the period; a lost
   *  one by its reason (null: none given). A deal reopened since is in none. */
  closed: ({
    pipelineId: string;
    status: Exclude<DealStatus, "OPEN">;
    lostReason: string | null;
  } & DealTotals)[];
  /** The deals created in the period that still exist. */
  created: { pipelineId: string; deals: number }[];
}

/**
 * Deals of live contacts only: a contact deleted for good takes its deals
 * with it (trigger `contact_deals`). Every write that places a deal locks the
 * pipeline `FOR SHARE` and then the stage it goes to `FOR UPDATE`: a stage
 * save waits, and two deals never get the same key. The new place is always
 * the top of that stage.
 */
/** A deal as a write found it, under its lock, and as it left it. */
export interface DealChange {
  before: Deal;
  after: Deal;
}

export interface IDealsRepository {
  findById(accountId: string, id: string): Promise<Deal | null>;
  findCard(accountId: string, id: string): Promise<DealCard | null>;
  /** In manual order: by position, byte by byte. */
  listByStage(accountId: string, stageId: string): Promise<Deal[]>;
  /** The contact's deals in every pipeline of the account, the newest
   *  first, at most `limit`. */
  listByContact(
    accountId: string,
    contactId: string,
    limit: number,
    before?: { at: Date; id: string },
  ): Promise<ContactDealDTO[]>;
  /** One page of one column of the pipeline, or of the whole pipeline. */
  listColumn(
    accountId: string,
    query: DealColumnQuery,
  ): Promise<DealColumnPage>;
  board(
    accountId: string,
    pipelineId: string,
    filter: DealFilter,
  ): Promise<DealBoardCounts>;
  /** At the top of the stage (of Concluído when it starts closed), for a
   *  live contact (else `CONTACT_NOT_FOUND`), in an open stage of the
   *  pipeline (else `PIPELINE_STAGE_NOT_FOUND`, or
   *  `DEAL_STATUS_STAGE_MISMATCH` for Concluído). The contact is locked until
   *  the deal commits, so deleting or merging it at the same time waits and
   *  takes the deal too. Null when the pipeline is not the account's. */
  create(accountId: string, data: CreateDealData): Promise<Deal | null>;
  /** A new open deal per contact, all at the top of the stage in the order
   *  given, in one transaction; the contacts are locked like `create`. A
   *  contact may already have deals in the pipeline: it gets one more. A
   *  contact that is not a live one of the account is skipped. The stage is
   *  checked like `create`. Null when the pipeline is not the account's, else
   *  the deals made, in the order given. */
  importMany(
    accountId: string,
    pipelineId: string,
    stageId: string,
    contactIds: string[],
  ): Promise<ImportedDeal[] | null>;
  /** Won or lost: to the top of Concluído. Open: back to the top of the
   *  stage it closed from, or Base. Won ↔ lost stays where it is. Null when
   *  the deal is gone. */
  changeStatus(
    accountId: string,
    id: string,
    change: { status: DealStatus; lostReason: string | null },
    now: Date,
  ): Promise<DealChange | null>;
  /** To `place.stageId`, after `beforeId` (else before `afterId`) as they
   *  are now; an anchor no longer in that stage is the top. A stage of
   *  another pipeline is `PIPELINE_STAGE_NOT_FOUND`; an open deal into
   *  Concluído is `DEAL_STATUS_STAGE_MISMATCH` (`Deal.moveTo`). A key past
   *  `MAX_DEAL_POSITION_LENGTH` renumbers the stage. Null when the deal is
   *  gone. */
  move(
    accountId: string,
    id: string,
    place: DealPlace,
    now: Date,
  ): Promise<DealChange | null>;
  /** The deal's own fields given, and the value it had; null when it is
   *  gone. */
  update(
    accountId: string,
    id: string,
    data: UpdateDealData,
  ): Promise<{ deal: Deal; valueBefore: number | null } | null>;
  /** One tag more, or one less. Null when the deal is gone. */
  changeTag(
    accountId: string,
    id: string,
    tagId: string,
    action: "tag" | "untag",
  ): Promise<DealTagsChange | null>;
  /** The deal's own tags, all of them; null when it is gone. */
  setTags(
    accountId: string,
    id: string,
    tagIds: string[],
  ): Promise<DealTagsChange | null>;
  delete(accountId: string, id: string): Promise<boolean>;
  /** To the target, or to nobody. A user that is not a live one of the
   *  account is `USER_NOT_FOUND`; the caller checks an agent. Null when the
   *  deal is gone. */
  assign(
    accountId: string,
    id: string,
    target: AssigneeTarget,
  ): Promise<DealAssignment | null>;
  /** A deal that is with nobody goes to the target, in one statement: of two
   *  asking at once, one gets it. `claimed` is false when nothing was written
   *  (a member who left takes nothing); the deal says who it is with. Null when
   *  the deal is gone. */
  claimFree(
    accountId: string,
    id: string,
    target: NonNullable<AssigneeTarget>,
  ): Promise<{ deal: Deal; claimed: boolean } | null>;
  /** System-triggered: open deals in the same stage for the days their
   *  pipeline says, of accounts with the module on, not told yet for this
   *  stay. Marked as told here, so only inside `atomic`, with their events. */
  markStalledInternal(now: Date, limit: number): Promise<StalledDeal[]>;
  /** Every deal of the agent is left with nobody, each with its event. How
   *  many were. */
  releaseAgentDeals(
    accountId: string,
    agentId: string,
    origin: ChangeOrigin,
  ): Promise<number>;
  /** How many deals each agent of the account has; one with none is absent. */
  countDealsByAgent(accountId: string): Promise<Map<string, number>>;
  /** The account's deals counted for a report: `from` counts, `to` does not. */
  report(
    accountId: string,
    period: { from: Date; to: Date },
  ): Promise<DealsReport>;
}
