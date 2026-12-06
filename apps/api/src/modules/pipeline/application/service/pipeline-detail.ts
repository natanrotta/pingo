import type { PipelineDetailDTO } from "@pingo/shared-types";
import type { PipelineGroup } from "@modules/pipeline/domain/entity/pipeline-group.entity";
import type { Pipeline } from "@modules/pipeline/domain/entity/pipeline.entity";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";

/** `dealCounts` by stage id; a stage missing from it holds none. */
export const pipelineDetail = (
  pipeline: Pipeline,
  group: PipelineGroup,
  stages: PipelineStage[],
  dealCounts: ReadonlyMap<string, number> = new Map(),
): PipelineDetailDTO => ({
  pipeline: pipeline.toJSON(),
  group: group.toJSON(),
  stages: stages.map((stage) => ({
    ...stage.toJSON(),
    dealCount: dealCounts.get(stage.id) ?? 0,
  })),
});
