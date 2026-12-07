import type {
  AvatarRef,
  DealSort,
  DealStatus,
  TagColor,
} from "@pingo/shared-types";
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
  /** Rich text as HTML, already normalized (blank is null). */
  description?: string | null;
  /** Created won or lost. */
  close?: { status: Exclude<DealStatus, "OPEN">; lostReason: string | null };
}

/** The deal's own fields: absent leaves one as it is, null clears it. */
export interface UpdateDealData {
  valueCents?: number | null;
  description?: string | null;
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
}

export interface DealTagRef {
  id: string;
  label: string;
  color: TagColor;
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
  description: string | null;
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
}

export interface DealColumnQuery {
  pipelineId: string;
  stageId: string;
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

/**
 * Deals of live contacts only: a contact deleted for good takes its deals
 * with it (trigger `contact_deals`). Every write that places a deal locks the
 * pipeline `FOR SHARE` and then the stage it goes to `FOR UPDATE`: a stage
 * save waits, and two deals never get the same key. The new place is always
 * the top of that stage.
 */
export interface IDealsRepository {
  findById(accountId: string, id: string): Promise<Deal | null>;
  findCard(accountId: string, id: string): Promise<DealCard | null>;
  /** In manual order: by position, byte by byte. */
  listByStage(accountId: string, stageId: string): Promise<Deal[]>;
  /** One page of one column of the pipeline. */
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
   *  how many deals were made. */
  importMany(
    accountId: string,
    pipelineId: string,
    stageId: string,
    contactIds: string[],
  ): Promise<number | null>;
  /** Won or lost: to the top of Concluído. Open: back to the top of the
   *  stage it closed from, or Base. Won ↔ lost stays where it is. Null when
   *  the deal is gone. */
  changeStatus(
    accountId: string,
    id: string,
    change: { status: DealStatus; lostReason: string | null },
    now: Date,
  ): Promise<Deal | null>;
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
  ): Promise<Deal | null>;
  /** The deal's own fields given; false when it is gone. */
  update(accountId: string, id: string, data: UpdateDealData): Promise<boolean>;
  /** The deal's own tags, all of them; false when it is gone. */
  setTags(accountId: string, id: string, tagIds: string[]): Promise<boolean>;
  delete(accountId: string, id: string): Promise<boolean>;
}
