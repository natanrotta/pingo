import {
  PipelineStage,
  type PipelineStageProps,
} from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";

export class InMemoryPipelineStagesRepository implements IPipelineStagesRepository {
  readonly rows = new Map<string, PipelineStageProps>();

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
}
