import { randomUUID } from "node:crypto";
import {
  PipelineStage,
  type PipelineStageProps,
} from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import { positionsBetween } from "@modules/pipeline/domain/value-object/deal-position";
import {
  planStages,
  type WantedStage,
} from "@modules/pipeline/domain/value-object/stages-plan";
import type { InMemoryDealsRepository } from "./in-memory-deals.repository";

/** In-memory stages for specs. With `deals` (`pipelineWorld`), a deleted
 *  stage's deals go to the end of Base, like the database. */
export class InMemoryPipelineStagesRepository implements IPipelineStagesRepository {
  readonly rows = new Map<string, PipelineStageProps>();
  deals?: InMemoryDealsRepository;

  async listByPipeline(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineStage[]> {
    return [...this.rows.values()]
      .filter(
        (row) => row.accountId === accountId && row.pipelineId === pipelineId,
      )
      .sort((a, b) => a.position - b.position)
      .map((row) => new PipelineStage(row));
  }

  async countDeals(
    accountId: string,
    pipelineId: string,
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const deal of this.deals?.rows.values() ?? []) {
      if (deal.accountId !== accountId || deal.pipelineId !== pipelineId)
        continue;
      counts.set(deal.stageId, (counts.get(deal.stageId) ?? 0) + 1);
    }
    return counts;
  }

  async save(
    accountId: string,
    pipelineId: string,
    wanted: WantedStage[],
  ): Promise<PipelineStage[] | null> {
    const current = await this.listByPipeline(accountId, pipelineId);
    if (current.length === 0) return null;
    const plan = planStages(current, wanted);
    const deals = this.deals?.rows;
    if (deals) {
      const moving = plan.removed.flatMap((stageId) =>
        [...deals.values()]
          .filter((deal) => deal.stageId === stageId)
          .sort((a, b) => (a.position < b.position ? -1 : 1)),
      );
      const inBase = [...deals.values()]
        .filter((deal) => deal.stageId === plan.entryId)
        .map((deal) => deal.position)
        .sort();
      const keys = positionsBetween(inBase.at(-1) ?? null, null, moving.length);
      moving.forEach((deal, index) => {
        deals.set(deal.id, {
          ...deal,
          stageId: plan.entryId,
          position: keys[index] as string,
          stageEnteredAt: new Date(),
        });
      });
    }
    for (const id of plan.removed) this.rows.delete(id);
    for (const stage of plan.kept) {
      const row = this.rows.get(stage.id) as PipelineStageProps;
      this.rows.set(stage.id, { ...row, ...stage });
    }
    for (const stage of plan.created) {
      const id = randomUUID();
      this.rows.set(id, {
        ...stage,
        id,
        accountId,
        pipelineId,
        kind: "CUSTOM",
      });
    }
    const exit = this.rows.get(plan.exit.id) as PipelineStageProps;
    this.rows.set(plan.exit.id, { ...exit, position: plan.exit.position });
    return this.listByPipeline(accountId, pipelineId);
  }
}
