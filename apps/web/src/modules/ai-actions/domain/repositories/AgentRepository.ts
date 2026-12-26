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

export interface AgentRepository {
  /** The account's agents, the oldest first. */
  list(signal?: AbortSignal): Promise<Agent[]>;
  create(input: CreateAgentInput): Promise<SavedAgent>;
  update(id: string, input: UpdateAgentInput): Promise<SavedAgent>;
  /** Its chats and deals go to the person who deletes it. */
  remove(id: string): Promise<void>;
  /** Its queue, the newest first. */
  listWorks(
    id: string,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<AgentWorksPage>;
  workEvents(
    id: string,
    workId: string,
    after: number,
    signal?: AbortSignal,
  ): Promise<AgentWorkEventsDTO>;
  workExecutions(
    id: string,
    workId: string,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<AgentExecutionsDTO>;
  workAttempts(
    id: string,
    workId: string,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<AgentAttemptsDTO>;
  /** Puts back in the queue what failed, was discarded or got no answer. */
  resendWork(id: string, workId: string): Promise<void>;
}
