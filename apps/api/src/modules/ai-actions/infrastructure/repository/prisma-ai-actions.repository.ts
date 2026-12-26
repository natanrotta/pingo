import { injectable } from "tsyringe";
import {
  AI_ACTION_OPEN_STATUSES,
  AI_ACTION_PENDING_STATUSES,
  AI_ACTION_VALID_HOURS,
  type AiActionBodyDTO,
  type AiActionEventType,
  type AiActionKindOrHandoff,
  type AiActionRunMode,
  type AiActionStatus,
  type AiActionTargetType,
  type AiActionVia,
} from "@pingo/shared-types";
import {
  appendAccountEvents,
  eventSubjectOf,
} from "@core/database/append-account-event";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import type {
  ai_action,
  ai_action_mode,
  ai_action_status,
  ai_action_via,
} from "@generated/prisma/client";
import {
  actionExpiry,
  AiAction,
  type AiActionEvent,
} from "@modules/ai-actions/domain/entity/ai-action.entity";
import type {
  AgentActionStats,
  AiActionRef,
  AiActionListFilter,
  AiActionTransition,
  CreateAiActionData,
  IAiActionsRepository,
  StalledAiActions,
  WorkCall,
} from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { actionLogFact } from "@modules/ai-actions/domain/value-object/action-log-fact";

const WITH_AGENT = {
  agent: { select: { id: true, key: true, name: true, color: true } },
} as const;

type Row = Prisma.ai_actionGetPayload<{ include: typeof WITH_AGENT }>;

const upper = <T extends string>(value: string): T => value.toUpperCase() as T;
const lower = <T extends string>(value: string): T => value.toLowerCase() as T;

const OPEN_STATUSES = AI_ACTION_OPEN_STATUSES.map((status) =>
  upper<ai_action_status>(status),
);
const PENDING_STATUSES = AI_ACTION_PENDING_STATUSES.map((status) =>
  upper<ai_action_status>(status),
);

const UNSETTLED_STATUSES: ai_action_status[] = [
  "PENDING",
  "APPROVED",
  "EXECUTING",
  "UNCONFIRMED",
];

/** The person of a line of the history. */
const userOf = (detail: unknown): string | null => {
  const id = (detail as { userId?: unknown } | null)?.userId;
  return typeof id === "string" ? id : null;
};

const json = (
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.JsonNull =>
  value === null || value === undefined
    ? Prisma.JsonNull
    : (value as Prisma.InputJsonValue);

/** The call of a work that was done, or may still be: the predicate of
 *  `ai_action_work_call_key`. */
const WORK_CALL_STATUSES: ai_action_status[] = [
  ...UNSETTLED_STATUSES,
  "EXECUTED",
  "HANDOFF_OPEN",
  "HANDOFF_ASSUMED",
  "HANDOFF_CLOSED",
];

@injectable()
export class PrismaAiActionsRepository implements IAiActionsRepository {
  private toEntity(row: Row, users: Map<string, string>): AiAction {
    const decidedBy = row.decided_by_user_id
      ? {
          id: row.decided_by_user_id,
          name: users.get(row.decided_by_user_id) ?? "",
        }
      : null;
    return new AiAction({
      id: row.id,
      accountId: row.account_id,
      agent: row.agent,
      tokenId: row.token_id,
      kind: row.kind as AiActionKindOrHandoff,
      mode: lower<AiActionRunMode>(row.mode),
      status: lower<AiActionStatus>(row.status),
      title: row.title,
      summary: row.summary,
      reason: row.reason,
      args: row.args,
      chatId: row.chat_id,
      dealId: row.deal_id,
      contactId: row.contact_id,
      campaignId: row.campaign_id,
      pipelineId: row.pipeline_id,
      targetType: row.target_type as AiActionTargetType | null,
      targetLabel: row.target_label,
      body: row.body as AiActionBodyDTO | null,
      result: row.result,
      error: row.error,
      decidedVia: row.decided_via ? lower<AiActionVia>(row.decided_via) : null,
      decidedBy,
      decidedAt: row.decided_at,
      decisionReason: row.decision_reason,
      expiresAt: row.expires_at ?? actionExpiry(row.created_at),
      code: row.code,
      workId: row.work_id,
      createdAt: row.created_at,
    });
  }

  private async namesOf(
    accountId: string,
    userIds: (string | null)[],
  ): Promise<Map<string, string>> {
    const ids = [...new Set(userIds.filter((id) => id !== null))];
    const users = ids.length
      ? await prisma.user.findMany({
          where: {
            id: { in: ids },
            memberships: { some: { account_id: accountId } },
          },
          select: { id: true, name: true },
        })
      : [];
    return new Map(users.map((user) => [user.id, user.name]));
  }

  /** The names of who decided, read once for the whole page. */
  private async toEntities(
    accountId: string,
    rows: Row[],
  ): Promise<AiAction[]> {
    const names = await this.namesOf(
      accountId,
      rows.map((row) => row.decided_by_user_id),
    );
    return rows.map((row) => this.toEntity(row, names));
  }

  /** The account's log, in the transaction of the change of the action. */
  private async log(
    tx: Prisma.TransactionClient,
    row: ai_action,
    change: Parameters<typeof actionLogFact>[1],
  ): Promise<void> {
    const fact = actionLogFact(
      {
        id: row.id,
        agentId: row.agent_id,
        kind: row.kind as AiActionKindOrHandoff,
        title: row.title,
      },
      change,
    );
    if (!fact) return;
    await appendAccountEvents(tx, {
      accountId: row.account_id,
      contactId: row.contact_id,
      campaignId: row.campaign_id,
      pipelineId: row.pipeline_id,
      ...(await eventSubjectOf(tx, row.account_id, {
        dealId: row.deal_id,
        chatId: row.chat_id,
      })),
      ...fact,
    });
  }

  async create(data: CreateAiActionData): Promise<AiAction | null> {
    try {
      const row = await prisma.$transaction(async (tx) => {
        const created = await tx.ai_action.create({
          data: {
            ...(data.id && { id: data.id }),
            account_id: data.accountId,
            agent_id: data.agentId,
            token_id: data.tokenId,
            kind: data.kind,
            mode: upper<ai_action_mode>(data.mode),
            status: upper<ai_action_status>(data.status),
            title: data.title,
            summary: data.summary ?? null,
            reason: data.reason ?? null,
            args: json(data.args ?? {}),
            dedupe_hash: data.dedupeHash ?? null,
            work_id: data.workId ?? null,
            work_call: data.workCall ?? null,
            run_at: data.runAt ?? null,
            chat_id: data.chatId ?? null,
            deal_id: data.dealId ?? null,
            contact_id: data.contactId ?? null,
            campaign_id: data.campaignId ?? null,
            pipeline_id: data.pipelineId ?? null,
            target_type: data.targetType ?? null,
            target_label: data.targetLabel ?? null,
            body: json(data.body),
            result: json(data.result),
            error: data.error ?? null,
            expires_at:
              data.status === "pending" ? actionExpiry(new Date()) : null,
            code: data.code,
          },
          include: WITH_AGENT,
        });
        await tx.ai_action_event.createMany({
          data: [
            { type: "requested" as AiActionEventType, detail: undefined },
            ...(data.event ? [data.event] : []),
          ].map((event, index) => ({
            account_id: data.accountId,
            action_id: created.id,
            type: event.type,
            detail: json(event.detail),
            // Two lines of the same instant keep their order.
            created_at: new Date(created.created_at.getTime() + index),
          })),
        });
        await this.log(tx, created, data);
        return created;
      });
      return this.toEntity(row, new Map());
    } catch (error) {
      // One pending request per dedupe hash, one open handoff per target, one
      // call of a work.
      if (
        (data.dedupeHash || data.workCall || data.status === "handoff_open") &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return null;
      }
      throw mapPrismaError(error);
    }
  }

  async findById(accountId: string, id: string): Promise<AiAction | null> {
    try {
      const row = await prisma.ai_action.findFirst({
        where: { id, account_id: accountId },
        include: WITH_AGENT,
      });
      return row ? (await this.toEntities(accountId, [row]))[0]! : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findUnsettledByDedupe(
    accountId: string,
    agentId: string,
    dedupeHash: string,
  ): Promise<AiAction | null> {
    try {
      const row = await prisma.ai_action.findFirst({
        where: {
          account_id: accountId,
          agent_id: agentId,
          dedupe_hash: dedupeHash,
          status: { in: UNSETTLED_STATUSES },
        },
        orderBy: { created_at: "desc" },
        include: WITH_AGENT,
      });
      return row ? this.toEntity(row, new Map()) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findByWorkCall(
    accountId: string,
    { workId, call }: WorkCall,
  ): Promise<AiAction | null> {
    try {
      const row = await prisma.ai_action.findFirst({
        where: {
          account_id: accountId,
          work_id: workId,
          work_call: call,
          status: { in: WORK_CALL_STATUSES },
        },
        include: WITH_AGENT,
      });
      return row ? this.toEntity(row, new Map()) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findEvents(
    accountId: string,
    actionId: string,
  ): Promise<AiActionEvent[]> {
    try {
      const rows = await prisma.ai_action_event.findMany({
        where: { account_id: accountId, action_id: actionId },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
      });
      const names = await this.namesOf(
        accountId,
        rows.map(({ detail }) => userOf(detail)),
      );
      return rows.map((row) => {
        const userId = userOf(row.detail);
        return {
          id: row.id,
          type: row.type as AiActionEventType,
          detail: row.detail as Record<string, unknown> | null,
          by: userId ? { id: userId, name: names.get(userId) ?? "" } : null,
          createdAt: row.created_at,
        };
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async list(
    accountId: string,
    filter: AiActionListFilter,
  ): Promise<{ items: AiAction[]; hasMore: boolean }> {
    const statuses = (
      filter.statuses?.map((status) => upper<ai_action_status>(status)) ?? []
    ).filter((status) => OPEN_STATUSES.includes(status) === filter.open);
    const search = filter.search?.trim();
    const where: Prisma.ai_actionWhereInput = {
      account_id: accountId,
      status: statuses.length
        ? { in: statuses }
        : filter.open
          ? { in: OPEN_STATUSES }
          : { notIn: OPEN_STATUSES },
      ...(filter.agentIds?.length && { agent_id: { in: filter.agentIds } }),
      ...(filter.kinds?.length && { kind: { in: filter.kinds } }),
      ...(filter.targetTypes?.length && {
        target_type: { in: filter.targetTypes },
      }),
      ...(filter.contactId && { contact_id: filter.contactId }),
      ...(filter.pipelineId && { pipeline_id: filter.pipelineId }),
      ...(filter.chatId && { chat_id: filter.chatId }),
      ...(filter.dealId && { deal_id: filter.dealId }),
      ...((filter.from || filter.until) && {
        created_at: {
          ...(filter.from && { gte: filter.from }),
          ...(filter.until && { lt: filter.until }),
        },
      }),
      AND: [
        ...(search
          ? [
              {
                OR: [
                  { title: { contains: search, mode: "insensitive" as const } },
                  {
                    summary: { contains: search, mode: "insensitive" as const },
                  },
                  {
                    target_label: {
                      contains: search,
                      mode: "insensitive" as const,
                    },
                  },
                ],
              },
            ]
          : []),
        ...(filter.cursor
          ? [
              {
                OR: [
                  { created_at: { lt: filter.cursor.createdAt } },
                  {
                    created_at: filter.cursor.createdAt,
                    id: { lt: filter.cursor.id },
                  },
                ],
              },
            ]
          : []),
      ],
    };
    try {
      const rows = await prisma.ai_action.findMany({
        where,
        include: WITH_AGENT,
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: filter.limit + 1,
      });
      const page = rows.slice(0, filter.limit);
      return {
        items: await this.toEntities(accountId, page),
        hasMore: rows.length > filter.limit,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countPending(accountId: string): Promise<number> {
    try {
      return await prisma.ai_action.count({
        where: { account_id: accountId, status: { in: PENDING_STATUSES } },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async statsByAgent(
    accountId: string,
  ): Promise<Map<string, AgentActionStats>> {
    try {
      const rows = await prisma.ai_action.groupBy({
        by: ["agent_id", "status"],
        where: { account_id: accountId },
        _count: { _all: true },
      });
      const stats = new Map<string, AgentActionStats>();
      for (const row of rows) {
        const entry = stats.get(row.agent_id) ?? { actions: 0, pending: 0 };
        entry.actions += row._count._all;
        if (PENDING_STATUSES.includes(row.status)) {
          entry.pending += row._count._all;
        }
        stats.set(row.agent_id, entry);
      }
      return stats;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async transition(
    accountId: string,
    id: string,
    from: AiActionStatus[],
    data: AiActionTransition,
  ): Promise<AiAction | null> {
    try {
      if (data.status === "approved" && !data.asAdmin) return null;
      const moved = await prisma.$transaction(async (tx) => {
        const [row] = await tx.ai_action.updateManyAndReturn({
          where: {
            id,
            account_id: accountId,
            // Applies to dashboard and delayed phone replies at decision time.
            ...(data.asAdmin && {
              account: {
                deleted_at: null,
                features: { some: { key: "AI_ACTIONS" } },
                memberships: {
                  some: {
                    user_id: data.asAdmin,
                    deleted_at: null,
                    role: "ADMIN",
                    user: { deleted_at: null, status: "ACTIVE" },
                  },
                },
              },
            }),
            // One the version before the queue approved has run already.
            ...(data.status === "executing" && { run_at: { not: null } }),
            ...(data.ofRun && { run_at: data.ofRun }),
            status: { in: from.map((s) => upper<ai_action_status>(s)) },
          },
          data: {
            status: upper<ai_action_status>(data.status),
            ...(data.result !== undefined && { result: json(data.result) }),
            ...(data.error !== undefined && { error: data.error }),
            ...(data.decisionReason && {
              decision_reason: data.decisionReason,
            }),
            ...(data.runAt && { run_at: data.runAt }),
            ...(data.decidedVia && {
              decided_via: upper<ai_action_via>(data.decidedVia),
              decided_by_user_id: data.decidedByUserId ?? null,
              decided_at: data.decidedAt ?? new Date(),
            }),
          },
        });
        if (!row) return false;
        if (data.event) {
          await tx.ai_action_event.create({
            data: {
              account_id: accountId,
              action_id: id,
              type: data.event.type,
              detail: json(data.event.detail),
            },
          });
        }
        await this.log(tx, row, data);
        return true;
      });
      return moved ? await this.findById(accountId, id) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async addEvent(
    accountId: string,
    actionId: string,
    type: AiActionEventType,
    detail?: Record<string, unknown>,
  ): Promise<void> {
    try {
      await prisma.ai_action_event.create({
        data: {
          account_id: accountId,
          action_id: actionId,
          type,
          detail: json(detail),
        },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async setNoticeMessage(
    accountId: string,
    actionId: string,
    messageId: string,
  ): Promise<void> {
    try {
      await prisma.ai_action.updateMany({
        where: { id: actionId, account_id: accountId },
        data: { notice_message_id: messageId },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findByNoticeMessage(
    accountId: string,
    messageId: string,
  ): Promise<AiAction | null> {
    try {
      const row = await prisma.ai_action.findFirst({
        where: { account_id: accountId, notice_message_id: messageId },
        include: WITH_AGENT,
      });
      return row ? this.toEntity(row, new Map()) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listStalledInternal(
    now: Date,
    {
      askAgainMs,
      interruptedMs,
    }: { askAgainMs: number; interruptedMs: number },
    limit: number,
  ): Promise<StalledAiActions> {
    const askAgain = new Date(now.getTime() - askAgainMs);
    const interrupted = new Date(now.getTime() - interruptedMs);
    try {
      // The states are written out: only so is `ai_action_moving_idx` used.
      // The approved go last: a queue that is stuck leaves them here, and they
      // must not hold back what expires.
      const rows = await prisma.$queryRaw<
        { id: string; account_id: string; stall: keyof StalledAiActions }[]
      >`
        SELECT a.id, a.account_id, CASE
          WHEN a.status = 'PENDING' THEN 'expired'
          WHEN a.status = 'APPROVED' AND a.run_at IS NOT NULL THEN 'notRun'
          WHEN a.status = 'APPROVED' AND EXISTS (
            SELECT 1 FROM ai_action_event e
            WHERE e.action_id = a.id AND e.type = 'executed') THEN 'ran'
          ELSE 'interrupted' END AS stall
        FROM ai_action a
        WHERE a.status IN ('PENDING', 'APPROVED', 'EXECUTING') AND (
          (a.status = 'PENDING' AND COALESCE(a.expires_at,
            a.created_at + make_interval(hours => ${AI_ACTION_VALID_HOURS}::int)
          ) <= ${now})
          OR (a.status = 'APPROVED' AND a.run_at <= ${askAgain})
          OR (a.status = 'APPROVED' AND a.run_at IS NULL
            AND a.updated_at <= ${interrupted})
          OR (a.status = 'EXECUTING' AND a.run_at <= ${interrupted}))
        ORDER BY a.status = 'APPROVED', a.updated_at
        LIMIT ${limit}`;
      const stalled: StalledAiActions = {
        expired: [],
        notRun: [],
        interrupted: [],
        ran: [],
      };
      for (const row of rows) {
        stalled[row.stall].push({ accountId: row.account_id, id: row.id });
      }
      return stalled;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listUntoldInternal(
    from: Date,
    until: Date,
    limit: number,
  ): Promise<AiActionRef[]> {
    try {
      // The states are written out: only so is `ai_action_settled_idx` used.
      const rows = await prisma.$queryRaw<{ id: string; account_id: string }[]>`
        SELECT a.id, a.account_id
        FROM ai_action a
        JOIN agent g ON g.id = a.agent_id
        WHERE a.mode = 'APPROVAL'
          AND a.status IN ('EXECUTED', 'FAILED', 'REFUSED', 'EXPIRED')
          AND a.updated_at > ${from} AND a.updated_at <= ${until}
          AND g.active AND g.deleted_at IS NULL AND g.queue_paused_at IS NULL
          AND g.hears_since <= a.updated_at
          AND g.hears_since <= COALESCE(a.decided_at, a.expires_at,
            a.created_at + make_interval(hours => ${AI_ACTION_VALID_HOURS}::int))
          AND COALESCE(g.hears ->> 'action.decided', 'true') <> 'false'
          AND NOT EXISTS (SELECT 1 FROM agent_work w
            WHERE w.agent_id = a.agent_id AND w.subject_id = a.id)
        ORDER BY a.updated_at
        LIMIT ${limit}`;
      return rows.map((row) => ({ accountId: row.account_id, id: row.id }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findOpenHandoffs(
    accountId: string,
    target: { chatId: string } | { dealId: string },
  ): Promise<AiAction[]> {
    try {
      const rows = await prisma.ai_action.findMany({
        where: {
          account_id: accountId,
          status: "HANDOFF_OPEN",
          ...("chatId" in target
            ? { chat_id: target.chatId }
            : { deal_id: target.dealId }),
        },
        include: WITH_AGENT,
      });
      return rows.map((row) => this.toEntity(row, new Map()));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
