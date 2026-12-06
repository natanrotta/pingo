import type { PipelineStage } from "../entity/pipeline-stage.entity";

export interface IPipelineStagesRepository {
  /** By position: Base first, Concluído last. */
  listByPipeline(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineStage[]>;
}
