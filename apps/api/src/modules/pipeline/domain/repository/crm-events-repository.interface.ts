import type { CrmEvent } from "../entity/crm-event.entity";

/** How many deals went from one stage to another, with the names the stages
 *  had at the newest of those moves. */
export interface StageMoveCount {
  fromStageId: string;
  fromStageName: string;
  toStageId: string;
  toStageName: string;
  deals: number;
}

/** The history of the deals: insert only. */
export interface ICrmEventsRepository {
  /** The event carries its account. One that is already there (a job run
   *  twice) is left as it is. */
  insert(event: CrmEvent): Promise<void>;
  /** The newest first, each with its author by name (a deleted agent too). */
  listByDeal(
    accountId: string,
    dealId: string,
    limit: number,
  ): Promise<CrmEvent[]>;
  /** The moves between stages recorded in the period (`from` counts, `to`
   *  does not), each deal once per pair of stages, the most frequent first:
   *  at most `limit` pairs. Deals removed since are counted too. */
  countStageMoves(
    accountId: string,
    period: { from: Date; to: Date },
    limit: number,
  ): Promise<StageMoveCount[]>;
}
