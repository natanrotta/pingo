import type { AccountEventType, DeviceType } from "@pingo/shared-types";
import type { AccountEvent } from "../entity/account-event.entity";

/** How many deals went from one stage to another, with the names the stages
 *  had at the newest of those moves. */
export interface StageMoveCount {
  fromStageId: string;
  fromStageName: string;
  toStageId: string;
  toStageName: string;
  deals: number;
}

export interface ContactEventsFilter {
  types: readonly AccountEventType[];
  channels: readonly DeviceType[];
  limit: number;
}

/** The account's log, read only: who changes a row writes its event, in the
 *  same transaction (`core/database/append-account-event.ts`). */
export interface IAccountEventsRepository {
  /** The newest first, each with its author by name (a deleted agent too). */
  listByDeal(
    accountId: string,
    dealId: string,
    limit: number,
  ): Promise<AccountEvent[]>;
  /** What happened to a contact, its deals and its conversations, and to the
   *  contacts merged into it, only of these types, and only the chats of
   *  these channels. A chat that started is one line, whatever the number of
   *  deals it is told on. The newest first. */
  listByContact(
    accountId: string,
    contactId: string,
    filter: ContactEventsFilter,
  ): Promise<AccountEvent[]>;
  /** The moves between stages recorded in the period (`from` counts, `to`
   *  does not), each deal once per pair of stages, the most frequent first:
   *  at most `limit` pairs. Deals removed since are counted too. */
  countStageMoves(
    accountId: string,
    period: { from: Date; to: Date },
    limit: number,
  ): Promise<StageMoveCount[]>;
}
