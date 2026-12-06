/**
 * The pipelines (origins) of the account, their groups and stages. The wire
 * contract is declared once in `@pingo/shared-types`.
 */
import type {
  CreatePipelineGroupRequestDTO,
  CreatePipelineRequestDTO,
  PipelineDetailDTO,
  PipelineDTO,
  PipelineGroupDTO,
  PipelineGroupWithPipelinesDTO,
  PipelineStageDTO,
  PipelineSummaryDTO,
  UpdatePipelineGroupRequestDTO,
  UpdatePipelineRequestDTO,
} from "@pingo/shared-types";

export type { PipelineEmoji, PipelineStageKind, TagColor } from "@pingo/shared-types";

export type PipelineGroup = PipelineGroupDTO;
/** A group with its origins, as the selector shows it. */
export type PipelineGroupWithPipelines = PipelineGroupWithPipelinesDTO;
export type Pipeline = PipelineDTO;
export type PipelineSummary = PipelineSummaryDTO;
export type PipelineDetail = PipelineDetailDTO;
export type PipelineStage = PipelineStageDTO;
export type CreatePipelineGroupInput = CreatePipelineGroupRequestDTO;
export type UpdatePipelineGroupInput = UpdatePipelineGroupRequestDTO;
export type CreatePipelineInput = CreatePipelineRequestDTO;
export type UpdatePipelineInput = UpdatePipelineRequestDTO;
