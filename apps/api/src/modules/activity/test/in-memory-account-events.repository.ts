import type {
  AccountEventPayloads,
  AssigneeDTO,
  DeviceType,
} from "@pingo/shared-types";
import {
  AccountEvent,
  type AccountEventProps,
} from "@modules/activity/domain/entity/account-event.entity";
import type {
  ContactEventsFilter,
  IAccountEventsRepository,
  StageMoveCount,
} from "@modules/activity/domain/repository/account-events-repository.interface";

type Row = Omit<AccountEventProps, "author" | "pipelineName">;

/** In-memory log for specs. `authors` are the names a read joins, by the id
 *  of the user or of the agent; `mergedInto` is the contact another one became
 *  part of. */
export class InMemoryAccountEventsRepository implements IAccountEventsRepository {
  readonly rows = new Map<string, Row>();
  readonly authors = new Map<string, AssigneeDTO>();
  readonly mergedInto = new Map<string, string>();

  seed(row: Row): void {
    this.rows.set(row.id, row);
  }

  private list(
    accountId: string,
    matches: (row: Row) => boolean,
    limit: number,
  ): AccountEvent[] {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId && matches(row))
      .sort(
        (a, b) =>
          b.occurredAt.getTime() - a.occurredAt.getTime() ||
          (a.id < b.id ? -1 : 1),
      )
      .slice(0, limit)
      .map((row) => {
        const { actor } = row.origin;
        const id = actor?.type === "user" ? actor.userId : actor?.agentId;
        return new AccountEvent({
          ...row,
          author: (id && this.authors.get(id)) || null,
          pipelineName: null,
        });
      });
  }

  async listByDeal(
    accountId: string,
    dealId: string,
    limit: number,
  ): Promise<AccountEvent[]> {
    return this.list(accountId, (row) => row.dealId === dealId, limit);
  }

  async listByContact(
    accountId: string,
    contactId: string,
    { types, channels, limit }: ContactEventsFilter,
  ): Promise<AccountEvent[]> {
    const isPerson = (id: string | null | undefined): boolean =>
      id === contactId || (!!id && isPerson(this.mergedInto.get(id)));
    return this.list(
      accountId,
      (row) =>
        isPerson(row.contactId) &&
        types.includes(row.type) &&
        (!("channel" in row.payload) ||
          channels.includes(row.payload.channel as DeviceType)),
      limit,
    );
  }

  async countStageMoves(
    accountId: string,
    { from, to }: { from: Date; to: Date },
    limit: number,
  ): Promise<StageMoveCount[]> {
    const moves = new Map<
      string,
      StageMoveCount & { seen: Set<string | null> }
    >();
    const newestFirst = [...this.rows.values()].sort(
      (a, b) => b.occurredAt.getTime() - a.occurredAt.getTime(),
    );
    for (const row of newestFirst) {
      if (
        row.accountId !== accountId ||
        row.type !== "deal.stage_moved" ||
        row.occurredAt < from ||
        row.occurredAt >= to
      ) {
        continue;
      }
      const payload = row.payload as AccountEventPayloads["deal.stage_moved"];
      const key = `${payload.fromStageId} ${payload.toStageId}`;
      const move = moves.get(key) ?? { ...payload, deals: 0, seen: new Set() };
      moves.set(key, move);
      move.seen.add(row.dealId);
      move.deals = move.seen.size;
    }
    return [...moves.values()]
      .sort(
        (a, b) =>
          b.deals - a.deals ||
          (`${a.fromStageId} ${a.toStageId}` < `${b.fromStageId} ${b.toStageId}`
            ? -1
            : 1),
      )
      .slice(0, limit)
      .map(({ seen: _seen, ...move }) => move);
  }
}
