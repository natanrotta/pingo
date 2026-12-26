/**
 * The agents vocabulary of the web module. The wire contract is declared once
 * in `@pingo/shared-types`; these aliases only give it the module's names.
 */
import type {
  AgentDTO,
  AgentSavedResponseDTO,
  AgentWorkDTO,
  AgentWorksDTO,
  CreateAgentRequestDTO,
  UpdateAgentRequestDTO,
} from "@pingo/shared-types";

export type {
  AgentEventType,
  AgentAttemptsDTO,
  AgentExecutionsDTO,
  AgentWorkEventsDTO,
  AgentHears,
  AgentPolicy,
  AgentWorkStatus,
  AiActionGroup,
  AiActionKind,
  AiActionMode,
} from "@pingo/shared-types";

export type Agent = AgentDTO;
export type CreateAgentInput = CreateAgentRequestDTO;
export type UpdateAgentInput = UpdateAgentRequestDTO;
/** Carries the webhook's secret only when the save generated it. */
export type SavedAgent = AgentSavedResponseDTO;
/** One item of an agent's queue. */
export type AgentWork = AgentWorkDTO;
export type AgentWorksPage = AgentWorksDTO;
