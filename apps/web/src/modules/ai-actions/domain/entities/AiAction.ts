/**
 * What the agents did and what waits for a person. The wire contract is
 * declared once in `@pingo/shared-types`; these aliases only give it the
 * module's names.
 */
import type {
  AdjustAiActionRequestDTO,
  AiActionDetailDTO,
  AiActionDTO,
  AiActionEventDTO,
  AiActionListDTO,
  AiActionsSummaryDTO,
  ListAiActionsRequestDTO,
} from "@pingo/shared-types";

export type {
  AiActionBlock,
  AiActionEventType,
  AiActionListTab,
  AiActionStatus,
  AiActionTargetType,
  AiActionVia,
} from "@pingo/shared-types";

/** A line of Pendentes or of Histórico. */
export type AiAction = AiActionDTO;
/** The line, its body and what happened to it. */
export type AiActionDetail = AiActionDetailDTO;
export type AiActionEvent = AiActionEventDTO;
export type AiActionPage = AiActionListDTO;
export type AiActionsSummary = AiActionsSummaryDTO;
export type AdjustAiActionInput = AdjustAiActionRequestDTO;
export type ListAiActionsInput = ListAiActionsRequestDTO;
/** What a list is narrowed by: the request without its tab and its page. */
export type AiActionListFilter = Omit<
  ListAiActionsInput,
  "tab" | "cursor" | "limit"
>;
