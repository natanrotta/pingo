import { injectable } from "tsyringe";
import { appendDealsRemoved } from "@core/database/append-deals-removed";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import {
  Prisma,
  type pipeline as PrismaPipeline,
} from "@generated/prisma/client";
import {
  type ChangeOrigin,
  inBatch,
} from "@modules/activity/domain/value-object/actor";
import { Pipeline } from "@modules/pipeline/domain/entity/pipeline.entity";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type {
  CreatePipelineData,
  IPipelinesRepository,
  PipelineSummary,
} from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import {
  pipelineGroupNotFound,
  pipelineNameTaken,
} from "@modules/pipeline/domain/value-object/pipeline-errors";
import { pipelineStageToEntity } from "./prisma-pipeline-stages.repository";

const isPrismaCode = (error: unknown, code: string): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

@injectable()
export class PrismaPipelinesRepository implements IPipelinesRepository {
  private toEntity(row: PrismaPipeline): Pipeline {
    return new Pipeline({
      id: row.id,
      accountId: row.account_id,
      groupId: row.group_id,
      name: row.name,
      position: row.position,
      stalledDays: row.stalled_days,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  async findById(accountId: string, id: string): Promise<Pipeline | null> {
    try {
      const row = await prisma.pipeline.findFirst({
        where: { id, account_id: accountId },
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listSummaries(accountId: string): Promise<PipelineSummary[]> {
    try {
      const rows = await prisma.pipeline.findMany({
        where: { account_id: accountId },
        orderBy: [{ position: "asc" }, { created_at: "asc" }, { id: "asc" }],
        include: { _count: { select: { deals: true, stages: true } } },
      });
      return rows.map(({ _count, ...row }) => ({
        pipeline: this.toEntity(row),
        dealCount: _count.deals,
        stageCount: _count.stages,
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async create(
    accountId: string,
    data: CreatePipelineData,
  ): Promise<{ pipeline: Pipeline; stages: PipelineStage[] }> {
    try {
      return await inTransaction(async (tx) => {
        const last = await tx.pipeline.aggregate({
          where: { account_id: accountId, group_id: data.groupId },
          _max: { position: true },
        });
        const row = await tx.pipeline.create({
          data: {
            account_id: accountId,
            group_id: data.groupId,
            name: data.name,
            position: (last._max.position ?? -1) + 1,
          },
        });
        const stages = await tx.pipeline_stage.createManyAndReturn({
          data: Pipeline.initialStages().map((stage) => ({
            ...stage,
            account_id: accountId,
            pipeline_id: row.id,
          })),
        });
        return {
          pipeline: this.toEntity(row),
          stages: stages
            .sort((a, b) => a.position - b.position)
            .map(pipelineStageToEntity),
        };
      });
    } catch (error) {
      // `pipeline_name_key` is the only unique a new pipeline can break, and
      // its group the only key it points to: a group deleted after the check.
      if (isPrismaCode(error, "P2002")) throw pipelineNameTaken();
      if (isPrismaCode(error, "P2003")) throw pipelineGroupNotFound();
      throw mapPrismaError(error);
    }
  }

  async update(
    accountId: string,
    id: string,
    changes: Partial<CreatePipelineData>,
  ): Promise<Pipeline | null> {
    try {
      return await inTransaction(async (tx) => {
        const current = await tx.pipeline.findFirst({
          where: { id, account_id: accountId },
        });
        if (!current) return null;
        const moves =
          changes.groupId !== undefined && changes.groupId !== current.group_id;
        const last = moves
          ? await tx.pipeline.aggregate({
              where: { account_id: accountId, group_id: changes.groupId },
              _max: { position: true },
            })
          : null;
        const row = await tx.pipeline.update({
          where: { id_account_id: { id, account_id: accountId } },
          data: {
            ...(changes.name !== undefined ? { name: changes.name } : {}),
            ...(last
              ? {
                  group_id: changes.groupId,
                  position: (last._max.position ?? -1) + 1,
                }
              : {}),
          },
        });
        return this.toEntity(row);
      });
    } catch (error) {
      if (isPrismaCode(error, "P2002")) throw pipelineNameTaken();
      if (isPrismaCode(error, "P2003")) throw pipelineGroupNotFound();
      // Deleted between the read and the write.
      if (isPrismaCode(error, "P2025")) return null;
      throw mapPrismaError(error);
    }
  }

  async setStalledDays(
    accountId: string,
    id: string,
    days: number | null,
  ): Promise<Pipeline | null> {
    try {
      const { count } = await prisma.pipeline.updateMany({
        where: { id, account_id: accountId },
        data: { stalled_days: days },
      });
      return count === 0 ? null : await this.findById(accountId, id);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async delete(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    try {
      return await inTransaction(async (tx) => {
        // Held: no deal enters while its deals are told and deleted.
        const [pipeline] = await tx.$queryRaw<{ name: string }[]>`
          SELECT name FROM pipeline
          WHERE id = ${id} AND account_id = ${accountId}
          FOR UPDATE`;
        if (!pipeline) return false;
        await appendDealsRemoved(
          tx,
          accountId,
          { pipelineId: id },
          inBatch(origin),
        );
        await tx.pipeline.delete({ where: { id, account_id: accountId } });
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
