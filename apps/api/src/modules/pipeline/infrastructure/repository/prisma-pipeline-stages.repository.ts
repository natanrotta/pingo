import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { pipeline_stage as PrismaPipelineStage } from "@generated/prisma/client";
import { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";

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
}
