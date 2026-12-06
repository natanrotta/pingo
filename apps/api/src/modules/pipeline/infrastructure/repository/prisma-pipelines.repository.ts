import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import {
  Prisma,
  type pipeline as PrismaPipeline,
} from "@generated/prisma/client";
import { Pipeline } from "@modules/pipeline/domain/entity/pipeline.entity";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type {
  CreatePipelineData,
  IPipelinesRepository,
} from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNameTaken } from "@modules/pipeline/domain/value-object/pipeline-errors";
import { pipelineStageToEntity } from "./prisma-pipeline-stages.repository";

@injectable()
export class PrismaPipelinesRepository implements IPipelinesRepository {
  private toEntity(row: PrismaPipeline): Pipeline {
    return new Pipeline({
      id: row.id,
      accountId: row.account_id,
      groupId: row.group_id,
      name: row.name,
      position: row.position,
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
      // `pipeline_name_key` is the only unique a new pipeline can break.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw pipelineNameTaken();
      }
      throw mapPrismaError(error);
    }
  }
}
