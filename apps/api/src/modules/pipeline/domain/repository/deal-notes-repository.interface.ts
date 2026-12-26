import type { Actor } from "@modules/activity/domain/value-object/actor";
import type { DealNote } from "@modules/pipeline/domain/entity/deal-note.entity";

export interface NewDealNote {
  dealId: string;
  author: Actor;
  text: string;
}

/** Only written and read: nothing edits or deletes a note. */
export interface IDealNotesRepository {
  /** In the unit of `IDealHistory.atomic`, with its event. */
  create(accountId: string, note: NewDealNote): Promise<DealNote>;
  /** The last ones of these deals together, the newest first. */
  listByDeals(
    accountId: string,
    dealIds: string[],
    limit: number,
  ): Promise<DealNote[]>;
  /** The ones of these ids the deal has, in no order. */
  findByIds(
    accountId: string,
    dealId: string,
    ids: string[],
  ): Promise<DealNote[]>;
}
