import { httpClient } from "@/core/http/httpClient";
import type { AgentRepository } from "@/modules/ai-actions/domain/repositories/AgentRepository";
import type {
  Agent,
  AgentWorksPage,
  AgentAttemptsDTO,
  AgentExecutionsDTO,
  AgentWorkEventsDTO,
  CreateAgentInput,
  SavedAgent,
  UpdateAgentInput,
} from "@/modules/ai-actions/domain/entities/Agent";

export class HttpAgentRepository implements AgentRepository {
  list(signal?: AbortSignal): Promise<Agent[]> {
    return httpClient.get<never, Agent[]>("/ai/agents", { signal });
  }

  create(input: CreateAgentInput): Promise<SavedAgent> {
    return httpClient.post<never, SavedAgent>("/ai/agents", input);
  }

  update(id: string, input: UpdateAgentInput): Promise<SavedAgent> {
    return httpClient.patch<never, SavedAgent>(`/ai/agents/${id}`, input);
  }

  async remove(id: string): Promise<void> {
    await httpClient.delete(`/ai/agents/${id}`);
  }

  listWorks(
    id: string,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<AgentWorksPage> {
    return httpClient.get<never, AgentWorksPage>(`/ai/agents/${id}/works`, {
      params: { cursor },
      signal,
    });
  }

  workEvents(id: string, workId: string, after: number, signal?: AbortSignal) {
    return httpClient.get<never, AgentWorkEventsDTO>(
      `/ai/agents/${id}/works/${workId}/events`,
      { params: { after }, signal },
    );
  }
  workExecutions(
    id: string,
    workId: string,
    cursor?: string,
    signal?: AbortSignal,
  ) {
    return httpClient.get<never, AgentExecutionsDTO>(
      `/ai/agents/${id}/works/${workId}/executions`,
      { params: { cursor }, signal },
    );
  }

  workAttempts(
    id: string,
    workId: string,
    cursor?: string,
    signal?: AbortSignal,
  ) {
    return httpClient.get<never, AgentAttemptsDTO>(
      `/ai/agents/${id}/works/${workId}/attempts`,
      { params: { cursor }, signal },
    );
  }

  async resendWork(id: string, workId: string): Promise<void> {
    await httpClient.post(`/ai/agents/${id}/works/${workId}/resend`);
  }
}
