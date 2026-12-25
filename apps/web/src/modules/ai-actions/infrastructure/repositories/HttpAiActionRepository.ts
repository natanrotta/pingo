import { httpClient } from "@/core/http/httpClient";
import type { AiActionRepository } from "@/modules/ai-actions/domain/repositories/AiActionRepository";
import type {
  AdjustAiActionInput,
  AiActionDetail,
  AiActionPage,
  AiActionsSummary,
  ListAiActionsInput,
} from "@/modules/ai-actions/domain/entities/AiAction";

export class HttpAiActionRepository implements AiActionRepository {
  list(input: ListAiActionsInput, signal?: AbortSignal): Promise<AiActionPage> {
    return httpClient.post<never, AiActionPage>("/ai/actions/list", input, {
      signal,
    });
  }

  getById(id: string, signal?: AbortSignal): Promise<AiActionDetail> {
    return httpClient.get<never, AiActionDetail>(`/ai/actions/${id}`, {
      signal,
    });
  }

  summary(signal?: AbortSignal): Promise<AiActionsSummary> {
    return httpClient.get<never, AiActionsSummary>("/ai/summary", { signal });
  }

  assume(id: string): Promise<AiActionDetail> {
    return httpClient.post<never, AiActionDetail>(`/ai/actions/${id}/assume`);
  }

  approve(id: string): Promise<AiActionDetail> {
    return httpClient.post<never, AiActionDetail>(`/ai/actions/${id}/approve`);
  }

  refuse(id: string): Promise<AiActionDetail> {
    return httpClient.post<never, AiActionDetail>(`/ai/actions/${id}/refuse`);
  }

  adjust(id: string, reason: string): Promise<AiActionDetail> {
    const body: AdjustAiActionInput = { reason };
    return httpClient.post<never, AiActionDetail>(
      `/ai/actions/${id}/adjust`,
      body,
    );
  }

  close(id: string): Promise<AiActionDetail> {
    return httpClient.post<never, AiActionDetail>(`/ai/actions/${id}/close`);
  }

  confirm(id: string): Promise<AiActionDetail> {
    return httpClient.post<never, AiActionDetail>(`/ai/actions/${id}/confirm`);
  }

  retry(id: string): Promise<AiActionDetail> {
    return httpClient.post<never, AiActionDetail>(`/ai/actions/${id}/retry`);
  }
}
