import { randomUUID } from "node:crypto";
import {
  AI_ACTION_OPEN_STATUSES,
  AI_ACTION_PENDING_STATUSES,
  type AiActionEventType,
  type AiActionStatus,
} from "@pingo/shared-types";
import {
  actionExpiry,
  AiAction,
  type AiActionEvent,
  type AiActionProps,
} from "@modules/ai-actions/domain/entity/ai-action.entity";
import type {
  AgentActionStats,
  AiActionListFilter,
  AiActionRef,
  AiActionTransition,
  CreateAiActionData,
  IAiActionsRepository,
  StalledAiActions,
  WorkCall,
} from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import { actionLogFact } from "@modules/ai-actions/domain/value-object/action-log-fact";

const PENDING: readonly AiActionStatus[] = AI_ACTION_PENDING_STATUSES;

export interface Row extends AiActionProps {
  dedupeHash: string | null;
  workCall: string | null;
  runAt: Date | null;
  updatedAt: Date;
}

/** In-memory actions for specs: the same rules the database enforces. */
export class InMemoryAiActionsRepository implements IAiActionsRepository {
  /** What the account's log got. */
  readonly logged: NewAccountEvent[] = [];
  readonly rows: Row[] = [];
  readonly events = new Map<string, AiActionEvent[]>();
  /** Message of the notifier → action. */
  readonly notices = new Map<string, string>();
  /** Who may approve; null: whoever asks. */
  admins: string[] | null = null;
  private clock = Date.UTC(2026, 11, 1, 10);

  private push(actionId: string, type: AiActionEventType, detail?: object) {
    const list = this.events.get(actionId) ?? [];
    const { userId } = (detail ?? {}) as { userId?: string };
    list.push({
      id: randomUUID(),
      type,
      detail: (detail as Record<string, unknown>) ?? null,
      by: userId ? { id: userId, name: "User" } : null,
      createdAt: new Date((this.clock += 1000)),
    });
    this.events.set(actionId, list);
  }

  async create(data: CreateAiActionData): Promise<AiAction | null> {
    if (
      data.dedupeHash &&
      this.rows.some(
        (row) =>
          row.status === "pending" &&
          row.agent.id === data.agentId &&
          row.dedupeHash === data.dedupeHash,
      )
    ) {
      return null;
    }
    if (
      data.workId &&
      data.workCall &&
      this.doneFor(data.accountId, {
        workId: data.workId,
        call: data.workCall,
      })
    ) {
      return null;
    }
    const createdAt = new Date((this.clock += 1000));
    const row: Row = {
      id: data.id ?? randomUUID(),
      accountId: data.accountId,
      agent: { id: data.agentId, key: "agent", name: "Agent", color: 0 },
      tokenId: data.tokenId,
      kind: data.kind,
      mode: data.mode,
      status: data.status,
      title: data.title,
      summary: data.summary ?? null,
      reason: data.reason ?? null,
      args: data.args,
      chatId: data.chatId ?? null,
      dealId: data.dealId ?? null,
      contactId: data.contactId ?? null,
      campaignId: data.campaignId ?? null,
      pipelineId: data.pipelineId ?? null,
      targetType: data.targetType ?? null,
      targetLabel: data.targetLabel ?? null,
      body: data.body ?? null,
      result: data.result ?? null,
      error: data.error ?? null,
      decidedVia: null,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      expiresAt: actionExpiry(new Date()),
      code: data.code,
      createdAt,
      dedupeHash: data.dedupeHash ?? null,
      workId: data.workId ?? null,
      workCall: data.workCall ?? null,
      runAt: data.runAt ?? null,
      updatedAt: new Date(),
    };
    this.rows.push(row);
    this.push(row.id, "requested");
    if (data.event) this.push(row.id, data.event.type, data.event.detail);
    this.log(row, data);
    return new AiAction(row);
  }

  private log(row: Row, change: Parameters<typeof actionLogFact>[1]): void {
    const fact = actionLogFact({ ...row, agentId: row.agent.id }, change);
    if (!fact) return;
    const { accountId, dealId, chatId, contactId, campaignId, pipelineId } =
      row;
    this.logged.push({
      ...{ accountId, dealId, chatId, contactId, campaignId, pipelineId },
      ...fact,
    });
  }

  private of(accountId: string): Row[] {
    return this.rows.filter((row) => row.accountId === accountId);
  }

  async findById(accountId: string, id: string): Promise<AiAction | null> {
    const row = this.of(accountId).find((item) => item.id === id);
    return row ? new AiAction(row) : null;
  }

  async findUnsettledByDedupe(
    accountId: string,
    agentId: string,
    dedupeHash: string,
  ): Promise<AiAction | null> {
    const row = this.of(accountId).find(
      (item) =>
        ["pending", "approved", "executing", "unconfirmed"].includes(
          item.status,
        ) &&
        item.agent.id === agentId &&
        item.dedupeHash === dedupeHash,
    );
    return row ? new AiAction(row) : null;
  }

  async findByWorkCall(
    accountId: string,
    work: WorkCall,
  ): Promise<AiAction | null> {
    const row = this.doneFor(accountId, work);
    return row ? new AiAction(row) : null;
  }

  /** What the unique index holds: read with no wait, so two calls at the same
   *  time see each other as they do in the database. */
  private doneFor(
    accountId: string,
    { workId, call }: WorkCall,
  ): Row | undefined {
    return this.of(accountId).find(
      (item) =>
        item.workId === workId &&
        item.workCall === call &&
        [
          "pending",
          "approved",
          "executing",
          "unconfirmed",
          "executed",
          "handoff_open",
          "handoff_assumed",
          "handoff_closed",
        ].includes(item.status),
    );
  }

  async findEvents(_accountId: string, id: string): Promise<AiActionEvent[]> {
    return this.events.get(id) ?? [];
  }

  async list(
    accountId: string,
    filter: AiActionListFilter,
  ): Promise<{ items: AiAction[]; hasMore: boolean }> {
    const search = filter.search?.toLowerCase();
    const { cursor } = filter;
    const rows = this.of(accountId)
      .filter(
        (row) => AI_ACTION_OPEN_STATUSES.includes(row.status) === filter.open,
      )
      .filter(
        (row) =>
          !filter.statuses?.length || filter.statuses.includes(row.status),
      )
      .filter(
        (row) =>
          !filter.agentIds?.length || filter.agentIds.includes(row.agent.id),
      )
      .filter((row) => !filter.kinds?.length || filter.kinds.includes(row.kind))
      .filter(
        (row) =>
          !filter.targetTypes?.length ||
          (row.targetType !== null &&
            filter.targetTypes.includes(row.targetType)),
      )
      .filter((row) => !filter.contactId || row.contactId === filter.contactId)
      .filter(
        (row) => !filter.pipelineId || row.pipelineId === filter.pipelineId,
      )
      .filter((row) => !filter.chatId || row.chatId === filter.chatId)
      .filter((row) => !filter.dealId || row.dealId === filter.dealId)
      .filter((row) => !filter.from || row.createdAt >= filter.from)
      .filter((row) => !filter.until || row.createdAt < filter.until)
      .filter(
        (row) =>
          !search ||
          [row.title, row.summary, row.targetLabel].some((text) =>
            text?.toLowerCase().includes(search),
          ),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .filter((row) => !cursor || row.createdAt < cursor.createdAt);
    return {
      items: rows.slice(0, filter.limit).map((row) => new AiAction(row)),
      hasMore: rows.length > filter.limit,
    };
  }

  async countPending(accountId: string): Promise<number> {
    return this.of(accountId).filter((row) => PENDING.includes(row.status))
      .length;
  }

  async statsByAgent(
    accountId: string,
  ): Promise<Map<string, AgentActionStats>> {
    const stats = new Map<string, AgentActionStats>();
    for (const row of this.of(accountId)) {
      const entry = stats.get(row.agent.id) ?? { actions: 0, pending: 0 };
      entry.actions += 1;
      if (PENDING.includes(row.status)) entry.pending += 1;
      stats.set(row.agent.id, entry);
    }
    return stats;
  }

  async transition(
    accountId: string,
    id: string,
    from: AiActionStatus[],
    data: AiActionTransition,
  ): Promise<AiAction | null> {
    const row = this.of(accountId).find((item) => item.id === id);
    if (!row || !from.includes(row.status)) return null;
    if (data.status === "approved" && !data.asAdmin) return null;
    if (data.asAdmin && this.admins && !this.admins.includes(data.asAdmin)) {
      return null;
    }
    if (data.status === "executing" && !row.runAt) return null;
    if (data.ofRun && row.runAt?.getTime() !== data.ofRun.getTime()) {
      return null;
    }
    row.status = data.status;
    row.updatedAt = new Date();
    if (data.runAt) row.runAt = data.runAt;
    if (data.decisionReason) row.decisionReason = data.decisionReason;
    if (data.result !== undefined) row.result = data.result;
    if (data.error !== undefined) row.error = data.error;
    if (data.decidedVia) {
      row.decidedVia = data.decidedVia;
      row.decidedBy = data.decidedByUserId
        ? { id: data.decidedByUserId, name: "User" }
        : null;
      row.decidedAt = data.decidedAt ?? new Date(this.clock);
    }
    if (data.event) this.push(id, data.event.type, data.event.detail);
    this.log(row, data);
    return new AiAction(row);
  }

  async addEvent(
    _accountId: string,
    actionId: string,
    type: AiActionEventType,
    detail?: Record<string, unknown>,
  ): Promise<void> {
    this.push(actionId, type, detail);
  }

  async setNoticeMessage(
    accountId: string,
    actionId: string,
    messageId: string,
  ): Promise<void> {
    if (this.of(accountId).some((row) => row.id === actionId)) {
      this.notices.set(messageId, actionId);
    }
  }

  async findByNoticeMessage(
    accountId: string,
    messageId: string,
  ): Promise<AiAction | null> {
    const id = this.notices.get(messageId);
    return id ? this.findById(accountId, id) : null;
  }

  async listStalledInternal(
    now: Date,
    {
      askAgainMs,
      interruptedMs,
    }: { askAgainMs: number; interruptedMs: number },
  ): Promise<StalledAiActions> {
    const isPast = (at: Date | null, ms: number): boolean =>
      at !== null && at.getTime() <= now.getTime() - ms;
    const refs = (which: (row: Row) => boolean) =>
      this.rows.filter(which).map(({ accountId, id }) => ({ accountId, id }));
    const isOld = (row: Row) =>
      row.status === "approved" &&
      !row.runAt &&
      isPast(row.updatedAt, interruptedMs);
    const hasRun = (row: Row) =>
      (this.events.get(row.id) ?? []).some(({ type }) => type === "executed");
    return {
      expired: refs((row) => row.status === "pending" && row.expiresAt <= now),
      notRun: refs(
        (row) => row.status === "approved" && isPast(row.runAt, askAgainMs),
      ),
      interrupted: refs(
        (row) =>
          (row.status === "executing" && isPast(row.runAt, interruptedMs)) ||
          (isOld(row) && !hasRun(row)),
      ),
      ran: refs((row) => isOld(row) && hasRun(row)),
    };
  }

  /** Set by a spec: the queue of the agents is not in here. */
  untold: AiActionRef[] = [];
  async listUntoldInternal(): Promise<AiActionRef[]> {
    return this.untold;
  }

  async findOpenHandoffs(
    accountId: string,
    target: { chatId: string } | { dealId: string },
  ): Promise<AiAction[]> {
    return this.of(accountId)
      .filter((row) => row.status === "handoff_open")
      .filter((row) =>
        "chatId" in target
          ? row.chatId === target.chatId
          : row.dealId === target.dealId,
      )
      .map((row) => new AiAction(row));
  }
}
