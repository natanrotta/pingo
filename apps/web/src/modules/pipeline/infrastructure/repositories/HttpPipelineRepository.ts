import { httpClient } from "@/core/http/httpClient";
import type { PipelineRepository } from "@/modules/pipeline/domain/repositories/PipelineRepository";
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

export class HttpPipelineRepository implements PipelineRepository {
  listGroups(signal?: AbortSignal): Promise<PipelineGroupWithPipelines[]> {
    return httpClient.get<never, PipelineGroupWithPipelines[]>(
      "/pipeline/groups",
      { signal },
    );
  }

  createGroup(input: CreatePipelineGroupInput): Promise<PipelineGroup> {
    return httpClient.post<CreatePipelineGroupInput, PipelineGroup>(
      "/pipeline/groups",
      input,
    );
  }

  updateGroup(id: string, input: UpdatePipelineGroupInput): Promise<PipelineGroup> {
    return httpClient.patch<UpdatePipelineGroupInput, PipelineGroup>(
      `/pipeline/groups/${id}`,
      input,
    );
  }

  deleteGroup(id: string): Promise<void> {
    return httpClient.delete<never, void>(`/pipeline/groups/${id}`);
  }

  getPipeline(id: string, signal?: AbortSignal): Promise<PipelineDetail> {
    return httpClient.get<never, PipelineDetail>(`/pipeline/pipelines/${id}`, {
      signal,
    });
  }

  createPipeline(input: CreatePipelineInput): Promise<PipelineDetail> {
    return httpClient.post<CreatePipelineInput, PipelineDetail>(
      "/pipeline/pipelines",
      input,
    );
  }

  updatePipeline(id: string, input: UpdatePipelineInput): Promise<Pipeline> {
    return httpClient.patch<UpdatePipelineInput, Pipeline>(
      `/pipeline/pipelines/${id}`,
      input,
    );
  }

  savePipelineStages(
    id: string,
    input: SavePipelineStagesInput,
  ): Promise<PipelineDetail> {
    return httpClient.put<SavePipelineStagesInput, PipelineDetail>(
      `/pipeline/pipelines/${id}/stages`,
      input,
    );
  }

  deletePipeline(id: string): Promise<void> {
    return httpClient.delete<never, void>(`/pipeline/pipelines/${id}`);
  }
}
