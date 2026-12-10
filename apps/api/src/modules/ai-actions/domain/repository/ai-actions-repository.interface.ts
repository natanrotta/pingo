import type {
  AiActionBodyDTO,
  AiActionEventType,
  AiActionKindOrHandoff,
  AiActionRunMode,
  AiActionStatus,
  AiActionTargetType,
  AiActionVia,
} from "@pingo/shared-types";
import type {
  AiAction,
  AiActionEvent,
} from "@modules/ai-actions/domain/entity/ai-action.entity";

export interface CreateAiActionData {
  /** Given when the id was needed before the row (the history of a deal
   *  already points at it). */
  id?: string;
  accountId: string;
  agentId: string;
  tokenId: string | null;
  kind: AiActionKindOrHandoff;
  mode: AiActionRunMode;
  status: AiActionStatus;
  title: string;
  summary?: string | null;
  reason?: string | null;
  args: unknown;
  dedupeHash?: string | null;
  chatId?: string | null;
  dealId?: string | null;
  contactId?: string | null;
  campaignId?: string | null;
  pipelineId?: string | null;
  targetType?: AiActionTargetType | null;
  targetLabel?: string | null;
  body?: AiActionBodyDTO | null;
  result?: unknown;
  error?: string | null;
  code: string;
  /** What happened to it at once, after "requested". */
  event?: { type: AiActionEventType; detail?: Record<string, unknown> };
}

export interface AiActionTransition {
  status: AiActionStatus;
  result?: unknown;
  error?: string | null;
  decidedVia?: AiActionVia;
  decidedByUserId?: string | null;
  decidedAt?: Date;
  event: { type: AiActionEventType; detail?: Record<string, unknown> };
}

export interface AiActionListFilter {
  /** What waits for the user, or everything else. */
  open: boolean;
  agentIds?: string[];
  statuses?: AiActionStatus[];
  kinds?: AiActionKindOrHandoff[];
  targetTypes?: AiActionTargetType[];
  contactId?: string;
  pipelineId?: string;
  search?: string;
  from?: Date;
  /** Exclusive. */
  until?: Date;
  /** Only the actions about this chat or this deal. */
  chatId?: string;
  dealId?: string;
  cursor?: { createdAt: Date; id: string };
  limit: number;
}

export interface AgentActionStats {
  actions: number;
  pending: number;
}

export interface IAiActionsRepository {
  /** Null when the agent already has a pending request for the same thing
   *  (`dedupeHash`): read that one with `findPendingByDedupe`. */
  create(data: CreateAiActionData): Promise<AiAction | null>;
  findById(accountId: string, id: string): Promise<AiAction | null>;
  findPendingByDedupe(
    accountId: string,
    agentId: string,
    dedupeHash: string,
  ): Promise<AiAction | null>;
  findEvents(accountId: string, actionId: string): Promise<AiActionEvent[]>;
  /** The newest first; one more than `limit` is never returned. */
  list(
    accountId: string,
    filter: AiActionListFilter,
  ): Promise<{ items: AiAction[]; hasMore: boolean }>;
  countOpen(accountId: string): Promise<number>;
  statsByAgent(accountId: string): Promise<Map<string, AgentActionStats>>;
  /**
   * Moves an action on, only from one of `from`: null when it was not there
   * any more (someone decided it first).
   */
  transition(
    accountId: string,
    id: string,
    from: AiActionStatus[],
    data: AiActionTransition,
  ): Promise<AiAction | null>;
  addEvent(
    accountId: string,
    actionId: string,
    type: AiActionEventType,
    detail?: Record<string, unknown>,
  ): Promise<void>;
  /** Which message of the notifier asked for this approval by WhatsApp. */
  setNoticeMessage(
    accountId: string,
    actionId: string,
    messageId: string,
  ): Promise<void>;
  /** The request a message of the notifier asked about, whatever became of it. */
  findByNoticeMessage(
    accountId: string,
    messageId: string,
  ): Promise<AiAction | null>;
  /** The handoffs of a chat or of a deal nobody took yet. */
  findOpenHandoffs(
    accountId: string,
    target: { chatId: string } | { dealId: string },
  ): Promise<AiAction[]>;
}
