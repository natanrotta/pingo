import type { BulkOperationDTO, BulkDealActionDTO } from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
import type { PipelineRepository } from "@/modules/pipeline/domain/repositories/PipelineRepository";
import type {
  AssigneeDTO,
  AssigneeResponseDTO,
  ContactDealPageDTO,
  CreateLostReasonRequestDTO,
  ListLostReasonsQueryDTO,
  LostReasonDTO,
  LostReasonPageDTO,
  PipelineWebhookAssigneesDTO,
  PipelineWebhookListDTO,
  SetAssigneeRequestDTO,
  SetPipelineStalledRequestDTO,
  SetPipelineWebhookActiveRequestDTO,
  SetPipelineWebhookAssigneeRequestDTO,
  TestPipelineWebhookRequestDTO,
} from "@pingo/shared-types";
import type {
  CreateDealInput,
  UpdateDealInput,
  CreatePipelineGroupInput,
  CreatePipelineInput,
  DealAssignee,
  DealAssigneeTarget,
  DealCard,
  DealFilter,
  DealHistory,
  DealNote,
  DealPage,
  ListDealsInput,
  Pipeline,
  PipelineBoard,
  PipelineDetail,
  PipelineGroup,
  PipelineGroupWithPipelines,
  SavePipelineStagesInput,
  ImportDealsInput,
  ImportDealsResult,
  MoveDealInput,
  UpdateDealStatusInput,
  UpdatePipelineGroupInput,
  UpdatePipelineInput,
  PipelineWebhook,
  PipelineWebhookTestResult,
  SavePipelineWebhookInput,
  WebhookAssigneeTarget,
} from "@/modules/pipeline/domain/entities/Pipeline";

export class HttpPipelineRepository implements PipelineRepository {
  bulkDeals(
    pipelineId: string,
    input: BulkDealActionDTO,
    ids: string[],
  ): Promise<BulkOperationDTO> {
    const data = { ...input, ids };
    return httpClient.post<typeof data, BulkOperationDTO>(
      `/pipeline/pipelines/${pipelineId}/deals/bulk`,
      data,
    );
  }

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

  updateGroup(
    id: string,
    input: UpdatePipelineGroupInput,
  ): Promise<PipelineGroup> {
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

  setStalledDays(id: string, days: number | null): Promise<Pipeline> {
    return httpClient.put<SetPipelineStalledRequestDTO, Pipeline>(
      `/pipeline/pipelines/${id}/stalled`,
      { days },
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

  getBoard(
    pipelineId: string,
    filter: DealFilter,
    signal?: AbortSignal,
  ): Promise<PipelineBoard> {
    return httpClient.post<DealFilter, PipelineBoard>(
      `/pipeline/pipelines/${pipelineId}/board`,
      filter,
      { signal },
    );
  }

  listDeals(
    pipelineId: string,
    input: ListDealsInput,
    signal?: AbortSignal,
  ): Promise<DealPage> {
    return httpClient.post<ListDealsInput, DealPage>(
      `/pipeline/pipelines/${pipelineId}/deals/list`,
      input,
      { signal },
    );
  }

  createDeal(pipelineId: string, input: CreateDealInput): Promise<DealCard> {
    return httpClient.post<CreateDealInput, DealCard>(
      `/pipeline/pipelines/${pipelineId}/deals`,
      input,
    );
  }

  getDeal(id: string, signal?: AbortSignal): Promise<DealCard> {
    return httpClient.get<never, DealCard>(`/pipeline/deals/${id}`, { signal });
  }

  updateDealStatus(
    id: string,
    input: UpdateDealStatusInput,
  ): Promise<DealCard> {
    return httpClient.patch<UpdateDealStatusInput, DealCard>(
      `/pipeline/deals/${id}/status`,
      input,
    );
  }

  moveDeal(id: string, input: MoveDealInput): Promise<DealCard> {
    return httpClient.patch<MoveDealInput, DealCard>(
      `/pipeline/deals/${id}/move`,
      input,
    );
  }

  importDeals(
    pipelineId: string,
    input: ImportDealsInput,
  ): Promise<ImportDealsResult> {
    return httpClient.post<ImportDealsInput, ImportDealsResult>(
      `/pipeline/pipelines/${pipelineId}/deals/import`,
      input,
    );
  }

  updateDeal(id: string, input: UpdateDealInput): Promise<DealCard> {
    return httpClient.patch<UpdateDealInput, DealCard>(
      `/pipeline/deals/${id}`,
      input,
    );
  }

  setDealTags(id: string, tagIds: string[]): Promise<DealCard> {
    return httpClient.put<{ tagIds: string[] }, DealCard>(
      `/pipeline/deals/${id}/tags`,
      {
        tagIds,
      },
    );
  }

  async setDealAssignee(
    id: string,
    assignee: DealAssigneeTarget,
  ): Promise<DealAssignee | null> {
    const answer = await httpClient.put<
      SetAssigneeRequestDTO,
      AssigneeResponseDTO
    >(`/pipeline/deals/${id}/assignee`, { assignee });
    return answer.assignee;
  }

  listContactDeals(
    contactId: string,
    signal?: AbortSignal,
    cursor?: string,
  ): Promise<ContactDealPageDTO> {
    return httpClient.get<never, ContactDealPageDTO>(
      `/pipeline/contacts/${contactId}/deals`,
      { signal, params: { paged: "1", cursor } },
    );
  }

  getDealHistory(id: string, signal?: AbortSignal): Promise<DealHistory> {
    return httpClient.get<never, DealHistory>(`/pipeline/deals/${id}/history`, {
      signal,
    });
  }

  addDealNote(id: string, text: string): Promise<DealNote> {
    return httpClient.post<never, DealNote>(`/pipeline/deals/${id}/notes`, {
      text,
    });
  }

  deleteDeal(id: string): Promise<void> {
    return httpClient.delete<never, void>(`/pipeline/deals/${id}`);
  }

  listLostReasons(
    query: ListLostReasonsQueryDTO,
    signal?: AbortSignal,
  ): Promise<LostReasonPageDTO> {
    return httpClient.get<never, LostReasonPageDTO>("/pipeline/lost-reasons", {
      params: query,
      signal,
    });
  }

  createLostReason(label: string): Promise<LostReasonDTO> {
    return httpClient.post<CreateLostReasonRequestDTO, LostReasonDTO>(
      "/pipeline/lost-reasons",
      {
        label,
      },
    );
  }

  async listWebhooks(
    pipelineId: string,
    signal?: AbortSignal,
  ): Promise<PipelineWebhook[]> {
    const answer = await httpClient.get<never, PipelineWebhookListDTO>(
      `/pipeline/pipelines/${pipelineId}/webhooks`,
      { signal },
    );
    return answer.webhooks;
  }

  createWebhook(
    pipelineId: string,
    input: SavePipelineWebhookInput,
  ): Promise<PipelineWebhook> {
    return httpClient.post<SavePipelineWebhookInput, PipelineWebhook>(
      `/pipeline/pipelines/${pipelineId}/webhooks`,
      input,
    );
  }

  updateWebhook(
    id: string,
    input: SavePipelineWebhookInput,
  ): Promise<PipelineWebhook> {
    return httpClient.put<SavePipelineWebhookInput, PipelineWebhook>(
      `/pipeline/webhooks/${id}`,
      input,
    );
  }

  setWebhookActive(id: string, isActive: boolean): Promise<PipelineWebhook> {
    return httpClient.patch<
      SetPipelineWebhookActiveRequestDTO,
      PipelineWebhook
    >(`/pipeline/webhooks/${id}/active`, { isActive });
  }

  setWebhookAssignee(
    id: string,
    assignee: WebhookAssigneeTarget,
  ): Promise<PipelineWebhook> {
    return httpClient.put<
      SetPipelineWebhookAssigneeRequestDTO,
      PipelineWebhook
    >(`/pipeline/webhooks/${id}/assignee`, { assignee });
  }

  async listWebhookAssignees(signal?: AbortSignal): Promise<AssigneeDTO[]> {
    const answer = await httpClient.get<never, PipelineWebhookAssigneesDTO>(
      "/pipeline/webhooks/assignees",
      { signal },
    );
    return answer.assignees;
  }

  deleteWebhook(id: string): Promise<void> {
    return httpClient.delete<never, void>(`/pipeline/webhooks/${id}`);
  }

  testWebhook(
    id: string,
    payload: Record<string, unknown>,
  ): Promise<PipelineWebhookTestResult> {
    return httpClient.post<
      TestPipelineWebhookRequestDTO,
      PipelineWebhookTestResult
    >(`/pipeline/webhooks/${id}/test`, { payload });
  }
}
