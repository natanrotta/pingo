import { randomUUID } from "node:crypto";
import {
  Deal,
  type DealProps,
  type DealState,
} from "@modules/pipeline/domain/entity/deal.entity";
import type {
  CreateDealData,
  IDealsRepository,
} from "@modules/pipeline/domain/repository/deals-repository.interface";

/** In-memory deals for specs, sorted like the `COLLATE "C"` column. */
export class InMemoryDealsRepository implements IDealsRepository {
  readonly rows = new Map<string, DealProps>();

  async findById(accountId: string, id: string): Promise<Deal | null> {
    const row = this.rows.get(id);
    return row?.accountId === accountId ? new Deal(row) : null;
  }

  async listByStage(accountId: string, stageId: string): Promise<Deal[]> {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId && row.stageId === stageId)
      .sort((a, b) => (a.position < b.position ? -1 : 1))
      .map((row) => new Deal(row));
  }

  async create(accountId: string, data: CreateDealData): Promise<Deal> {
    Deal.assertOpensIn(data.stage);
    const now = new Date();
    const props: DealProps = {
      id: randomUUID(),
      accountId,
      pipelineId: data.stage.pipelineId,
      stageId: data.stage.id,
      contactId: data.contactId,
      position: data.position,
      tagIds: data.tagIds,
      status: "OPEN",
      stageEnteredAt: now,
      reopenStageId: null,
      lostReason: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(props.id, props);
    return new Deal(props);
  }

  async saveState(
    accountId: string,
    id: string,
    state: DealState,
  ): Promise<Deal | null> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return null;
    const saved: DealProps = { ...row, ...state, updatedAt: new Date() };
    this.rows.set(id, saved);
    return new Deal(saved);
  }

  async delete(accountId: string, id: string): Promise<boolean> {
    if (this.rows.get(id)?.accountId !== accountId) return false;
    return this.rows.delete(id);
  }
}
