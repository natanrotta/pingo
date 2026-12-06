import type { PipelineDetailDTO } from "@pingo/shared-types";
import type { PipelineGroup } from "@modules/pipeline/domain/entity/pipeline-group.entity";
import type { Pipeline } from "@modules/pipeline/domain/entity/pipeline.entity";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";

export const pipelineDetail = (
  pipeline: Pipeline,
  group: PipelineGroup,
  stages: PipelineStage[],
): PipelineDetailDTO => ({
  pipeline: pipeline.toJSON(),
  group: group.toJSON(),
  stages: stages.map((stage) => stage.toJSON()),
});
