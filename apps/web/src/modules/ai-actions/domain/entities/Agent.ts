/**
 * The agents vocabulary of the web module. The wire contract is declared once
 * in `@pingo/shared-types`; these aliases only give it the module's names.
 */
import type {
  AgentDTO,
  AgentSavedResponseDTO,
  CreateAgentRequestDTO,
  UpdateAgentRequestDTO,
} from "@pingo/shared-types";

export type {
  AgentPolicy,
  AiActionGroup,
  AiActionKind,
  AiActionMode,
} from "@pingo/shared-types";

export type Agent = AgentDTO;
export type CreateAgentInput = CreateAgentRequestDTO;
export type UpdateAgentInput = UpdateAgentRequestDTO;
/** Carries the webhook's secret only when the save generated it. */
export type SavedAgent = AgentSavedResponseDTO;
