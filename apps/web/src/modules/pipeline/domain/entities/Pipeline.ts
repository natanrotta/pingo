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
  PipelineStageWithCountDTO,
  PipelineSummaryDTO,
  SavePipelineStagesRequestDTO,
  SaveStageInputDTO,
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
/** A stage on the board or in the editor, with how many deals it holds. */
export type PipelineStageWithCount = PipelineStageWithCountDTO;
export type SaveStageInput = SaveStageInputDTO;
export type SavePipelineStagesInput = SavePipelineStagesRequestDTO;
export type CreatePipelineGroupInput = CreatePipelineGroupRequestDTO;
export type UpdatePipelineGroupInput = UpdatePipelineGroupRequestDTO;
export type CreatePipelineInput = CreatePipelineRequestDTO;
export type UpdatePipelineInput = UpdatePipelineRequestDTO;
