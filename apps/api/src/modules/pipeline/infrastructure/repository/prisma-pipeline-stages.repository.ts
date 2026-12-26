import { injectable } from "tsyringe";
import {
  appendAccountEvents,
  assigneeTargetOf,
} from "@core/database/append-account-event";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import type { pipeline_stage as PrismaPipelineStage } from "@generated/prisma/client";
import {
  type ChangeOrigin,
  inBatch,
} from "@modules/activity/domain/value-object/actor";
import { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import { positionsBetween } from "@modules/pipeline/domain/value-object/deal-position";
import {
  planStages,
  type WantedStage,
} from "@modules/pipeline/domain/value-object/stages-plan";

export const pipelineStageToEntity = (
  row: PrismaPipelineStage,
): PipelineStage =>
  new PipelineStage({
    id: row.id,
    accountId: row.account_id,
    pipelineId: row.pipeline_id,
    name: row.name,
    color: row.color,
    kind: row.kind,
    position: row.position,
  });

@injectable()
export class PrismaPipelineStagesRepository implements IPipelineStagesRepository {
  async listByPipeline(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineStage[]> {
    try {
      const rows = await prisma.pipeline_stage.findMany({
        where: { account_id: accountId, pipeline_id: pipelineId },
        orderBy: { position: "asc" },
      });
      return rows.map(pipelineStageToEntity);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countDeals(
    accountId: string,
    pipelineId: string,
  ): Promise<Map<string, number>> {
    try {
      const rows = await prisma.deal.groupBy({
        by: ["stage_id"],
        where: { account_id: accountId, pipeline_id: pipelineId },
        _count: { _all: true },
      });
      return new Map(rows.map((row) => [row.stage_id, row._count._all]));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async save(
    accountId: string,
    pipelineId: string,
    wanted: WantedStage[],
    origin: ChangeOrigin,
  ): Promise<PipelineStage[] | null> {
    try {
      return await inTransaction(async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM pipeline
          WHERE id = ${pipelineId} AND account_id = ${accountId}
          FOR UPDATE`;
        if (locked.length === 0) return null;
        const current = (
          await tx.pipeline_stage.findMany({
            where: { account_id: accountId, pipeline_id: pipelineId },
          })
        ).map(pipelineStageToEntity);
        const plan = planStages(current, wanted);

        if (plan.removed.length > 0) {
          const order = new Map(plan.removed.map((id, index) => [id, index]));
          const moving = (
            await tx.deal.findMany({
              where: { account_id: accountId, stage_id: { in: plan.removed } },
              select: {
                id: true,
                stage_id: true,
                position: true,
                contact_id: true,
                assignee_user_id: true,
                assignee_agent_id: true,
              },
            })
          ).sort(
            (a, b) =>
              (order.get(a.stage_id) ?? 0) - (order.get(b.stage_id) ?? 0) ||
              (a.position < b.position ? -1 : a.position > b.position ? 1 : 0),
          );
          if (moving.length > 0) {
            const last = await tx.deal.findFirst({
              where: { account_id: accountId, stage_id: plan.entryId },
              orderBy: { position: "desc" },
              select: { position: true },
            });
            const keys = positionsBetween(
              last?.position ?? null,
              null,
              moving.length,
            );
            await tx.$executeRaw`
              UPDATE deal SET
                stage_id = ${plan.entryId},
                position = moved.position,
                stage_entered_at = now(),
                updated_at = now()
              FROM unnest(${moving.map((deal) => deal.id)}::text[], ${keys}::text[])
                AS moved(id, position)
              WHERE deal.id = moved.id AND deal.account_id = ${accountId}`;
            const nameOf = new Map(current.map(({ id, name }) => [id, name]));
            const batch = inBatch(origin);
            await appendAccountEvents(
              tx,
              moving.map((deal) => ({
                accountId,
                type: "deal.stage_moved",
                dealId: deal.id,
                pipelineId,
                contactId: deal.contact_id,
                assignee: assigneeTargetOf(deal),
                origin: batch,
                payload: {
                  fromStageId: deal.stage_id,
                  fromStageName: nameOf.get(deal.stage_id) ?? "",
                  toStageId: plan.entryId,
                  toStageName: nameOf.get(plan.entryId) ?? "",
                },
              })),
            );
          }
          await tx.pipeline_stage.deleteMany({
            where: { account_id: accountId, id: { in: plan.removed } },
          });
        }
        for (const stage of plan.kept) {
          await tx.pipeline_stage.update({
            where: { id: stage.id },
            data: {
              name: stage.name,
              color: stage.color,
              position: stage.position,
            },
          });
        }
        if (plan.created.length > 0) {
          await tx.pipeline_stage.createMany({
            data: plan.created.map((stage) => ({
              ...stage,
              kind: "CUSTOM" as const,
              account_id: accountId,
              pipeline_id: pipelineId,
            })),
          });
        }
        await tx.pipeline_stage.update({
          where: { id: plan.exit.id },
          data: { position: plan.exit.position },
        });
        const rows = await tx.pipeline_stage.findMany({
          where: { account_id: accountId, pipeline_id: pipelineId },
          orderBy: { position: "asc" },
        });
        return rows.map(pipelineStageToEntity);
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
