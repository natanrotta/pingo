import type { LabelPosition } from "@shared/util/label-cursor";
import type { LostReason } from "../entity/lost-reason.entity";

export interface LostReasonPageQuery {
  /** A piece of the label, any case. */
  search?: string;
  /** The last one of the previous page. */
  after?: LabelPosition;
  limit: number;
}

export interface LostReasonPage {
  reasons: LostReason[];
  /** Where the next page starts; null on the last one. */
  next: LabelPosition | null;
}

/** Live reasons only (soft delete). A label is one live reason's per
 *  account, whatever its case (`deal_lost_reason_label_key`). */
export interface ILostReasonsRepository {
  /** By label, then id. */
  list(accountId: string, query: LostReasonPageQuery): Promise<LostReasonPage>;
  /** Null when it is not a live one of the account. */
  findById(accountId: string, id: string): Promise<LostReason | null>;
  /** The live reason with this label, any case, or a new one; safe to call
   *  at the same time (the loser of a race reads the winner's). */
  findOrCreate(
    accountId: string,
    label: string,
  ): Promise<{ reason: LostReason; created: boolean }>;
}
