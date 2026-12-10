import { httpClient } from "@/core/http/httpClient";
import type { AgentRepository } from "@/modules/ai-actions/domain/repositories/AgentRepository";
import type {
  Agent,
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
}
