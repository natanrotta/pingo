import type {
  AiActionBodyDTO,
  AiActionEventType,
  AiActionKindOrHandoff,
  AiActionRunMode,
  AiActionStatus,
  AiActionTargetType,
  AiActionVia,
} from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type {
  AiAction,
  AiActionEvent,
} from "@modules/ai-actions/domain/entity/ai-action.entity";

/** A call that says which work of the queue it answers. */
export interface WorkCall {
  workId: string;
  /** The tool and its data, as they came (`workCallOf`). */
  call: string;
}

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
  workId?: string | null;
  /** Given, the same call of the work is made once. */
  workCall?: string | null;
  /** Of one that runs from the start: when it started to. */
  runAt?: Date;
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
  /** What the agent has to change to ask again. */
  decisionReason?: string;
  /** Who gave it up, when nobody answered it. */
  origin?: ChangeOrigin;
  /** Only if this user is, now, an ADMIN of an account with the module: a yes
   *  is nobody else's to give, and needs it. */
  asAdmin?: string;
  /** Put in line to run, or started to, at this moment. */
  runAt?: Date;
  /** Only while it is of the run that started then: a later one settles
   *  itself. */
  ofRun?: Date;
  /** Its line of the history; `detail.userId` is the person who did it. */
  event?: { type: AiActionEventType; detail?: Record<string, unknown> };
}

/** An action of any account, for the sweep. */
export interface AiActionRef {
  accountId: string;
  id: string;
}

export interface StalledAiActions {
  /** Nobody answered them in time. */
  expired: AiActionRef[];
  /** Approved, and their run was never asked for or was lost. */
  notRun: AiActionRef[];
  /** They started to run and never said how it went. */
  interrupted: AiActionRef[];
  /** Run in the request by the version before the queue, which called them
   *  approved. Only the ones of its last minutes. */
  ran: AiActionRef[];
}

export interface AiActionListFilter {
  /** What waits for the user or was just approved (`AI_ACTION_OPEN_STATUSES`),
   *  or everything else. */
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
   *  (`dedupeHash`), or already made this call for the work (`workCall`): read
   *  that one with `findUnsettledByDedupe` or `findByWorkCall`. */
  create(data: CreateAiActionData): Promise<AiAction | null>;
  findById(accountId: string, id: string): Promise<AiAction | null>;
  /** The same request, not done yet: it waits, was approved, runs, or
   *  stopped midway. Asked again it would run twice. */
  findUnsettledByDedupe(
    accountId: string,
    agentId: string,
    dedupeHash: string,
  ): Promise<AiAction | null>;
  /** The same call of the same work, when it was done or still may be. */
  findByWorkCall(accountId: string, work: WorkCall): Promise<AiAction | null>;
  findEvents(accountId: string, actionId: string): Promise<AiActionEvent[]>;
  /** The newest first; one more than `limit` is never returned. */
  list(
    accountId: string,
    filter: AiActionListFilter,
  ): Promise<{ items: AiAction[]; hasMore: boolean }>;
  /** What waits for the user. */
  countPending(accountId: string): Promise<number>;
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
  /** What only time changes, of every account: never for a request. A run is
   *  asked for again after `askAgainMs` and taken as lost after
   *  `interruptedMs`. */
  listStalledInternal(
    now: Date,
    after: { askAgainMs: number; interruptedMs: number },
    limit: number,
  ): Promise<StalledAiActions>;
  /** Requests that ended between the two moments and whose agent, which hears
   *  of it, was not told: the process died in between. Of every account: only
   *  for the sweep. */
  listUntoldInternal(
    from: Date,
    until: Date,
    limit: number,
  ): Promise<AiActionRef[]>;
  /** The handoffs of a chat or of a deal nobody took yet. */
  findOpenHandoffs(
    accountId: string,
    target: { chatId: string } | { dealId: string },
  ): Promise<AiAction[]>;
}
