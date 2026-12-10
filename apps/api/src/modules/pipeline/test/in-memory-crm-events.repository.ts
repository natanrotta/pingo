import type { AssigneeDTO, DealEventPayloads } from "@pingo/shared-types";
import {
  CrmEvent,
  type CrmEventProps,
} from "@modules/pipeline/domain/entity/crm-event.entity";
import type {
  ICrmEventsRepository,
  StageMoveCount,
} from "@modules/pipeline/domain/repository/crm-events-repository.interface";

/** In-memory history for specs. `authors` are the names a read joins, by the
 *  id of the user or of the agent. */
export class InMemoryCrmEventsRepository implements ICrmEventsRepository {
  readonly rows = new Map<string, CrmEventProps>();
  readonly authors = new Map<string, AssigneeDTO>();

  seed(props: CrmEventProps): void {
    this.rows.set(props.id, props);
  }

  async insert(event: CrmEvent): Promise<void> {
    if (this.rows.has(event.id)) return;
    this.rows.set(event.id, {
      id: event.id,
      accountId: event.accountId,
      dealId: event.dealId,
      contactId: event.contactId,
      type: event.type,
      origin: event.origin,
      aiActionId: event.aiActionId,
      payload: event.payload,
      occurredAt: event.occurredAt,
    });
  }

  async listByDeal(
    accountId: string,
    dealId: string,
    limit: number,
  ): Promise<CrmEvent[]> {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId && row.dealId === dealId)
      .sort(
        (a, b) =>
          b.occurredAt.getTime() - a.occurredAt.getTime() ||
          (a.id < b.id ? -1 : 1),
      )
      .slice(0, limit)
      .map((row) => {
        const { actor } = row.origin;
        const id = actor?.type === "user" ? actor.userId : actor?.agentId;
        return new CrmEvent({
          ...row,
          author: (id && this.authors.get(id)) || null,
        });
      });
  }

  async countStageMoves(
    accountId: string,
    { from, to }: { from: Date; to: Date },
    limit: number,
  ): Promise<StageMoveCount[]> {
    const moves = new Map<string, StageMoveCount & { seen: Set<string> }>();
    const newestFirst = [...this.rows.values()].sort(
      (a, b) => b.occurredAt.getTime() - a.occurredAt.getTime(),
    );
    for (const row of newestFirst) {
      if (
        row.accountId !== accountId ||
        row.type !== "stage_moved" ||
        row.occurredAt < from ||
        row.occurredAt >= to
      ) {
        continue;
      }
      const payload = row.payload as DealEventPayloads["stage_moved"];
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
