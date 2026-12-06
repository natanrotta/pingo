import type {
  CreatePipelineGroupInput,
  CreatePipelineInput,
  Pipeline,
  PipelineDetail,
  PipelineGroup,
  PipelineGroupWithPipelines,
  SavePipelineStagesInput,
  UpdatePipelineGroupInput,
  UpdatePipelineInput,
} from "@/modules/pipeline/domain/entities/Pipeline";

export interface PipelineRepository {
  /** Every group, the default first, each with its origins. */
  listGroups(signal?: AbortSignal): Promise<PipelineGroupWithPipelines[]>;
  createGroup(input: CreatePipelineGroupInput): Promise<PipelineGroup>;
  updateGroup(id: string, input: UpdatePipelineGroupInput): Promise<PipelineGroup>;
  /** Its origins move to the default group. */
  deleteGroup(id: string): Promise<void>;
  getPipeline(id: string, signal?: AbortSignal): Promise<PipelineDetail>;
  createPipeline(input: CreatePipelineInput): Promise<PipelineDetail>;
  updatePipeline(id: string, input: UpdatePipelineInput): Promise<Pipeline>;
  /** Every stage between Base and Concluído, in order; a deleted stage's
   *  deals go to Base. */
  savePipelineStages(id: string, input: SavePipelineStagesInput): Promise<PipelineDetail>;
  /** For good, with its stages and deals. */
  deletePipeline(id: string): Promise<void>;
}
