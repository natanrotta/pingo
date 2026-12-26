import type {
  AiActionDetail,
  AiActionPage,
  AiActionsSummary,
  ListAiActionsInput,
} from "@/modules/ai-actions/domain/entities/AiAction";

export interface AiActionRepository {
  /** A page of Pendentes or of Histórico, the newest first. */
  list(input: ListAiActionsInput, signal?: AbortSignal): Promise<AiActionPage>;
  getById(id: string, signal?: AbortSignal): Promise<AiActionDetail>;
  /** How many approvals and handoffs wait for the user. */
  summary(signal?: AbortSignal): Promise<AiActionsSummary>;
  /** A handoff: the user becomes the assignee and the agent stops there. */
  assume(id: string): Promise<AiActionDetail>;
  approve(id: string): Promise<AiActionDetail>;
  /** Its chat or deal goes to the user. */
  refuse(id: string): Promise<AiActionDetail>;
  /** The no that leaves the work with the agent, which reads the reason. */
  adjust(id: string, reason: string): Promise<AiActionDetail>;
  /** A handoff nobody takes: it goes back to the agent. */
  close(id: string): Promise<AiActionDetail>;
  /** An action that stopped midway: it was done. */
  confirm(id: string): Promise<AiActionDetail>;
  /** An action that stopped midway: it was not done, so it runs again. */
  retry(id: string): Promise<AiActionDetail>;
}
