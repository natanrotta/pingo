import { injectable } from "tsyringe";
import {
  type AccountEventType,
  type AgentQueueMessage,
  type AgentAttemptDTO,
  MAX_WORK_EVENTS,
  type AgentWorkStop,
  type AgentWorkSubjectType,
  type AiActionStatus,
  normalizeSeatFeatures,
  type PlatformFeature,
} from "@pingo/shared-types";
import { hasModules } from "@core/database/account-features";
import {
  dropAgentDeliveries,
  queueAgentDelivery,
} from "@core/database/agent-deliveries";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import type { AccountEventRecord } from "@modules/activity/domain/value-object/event-message";
import { EventReader } from "@modules/activity/domain/value-object/event-reader";
import {
  AgentWork,
  RESENDABLE,
} from "@modules/ai-actions/domain/entity/agent-work.entity";
import { NO_URL } from "@modules/ai-actions/domain/provider/agent-work-line.interface";
import type {
  AgentQueueRef,
  AgentWorkFilter,
  IAgentWorksRepository,
  UnsettledWork,
  WorkOutcome,
} from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import {
  type AgentQueueState,
  type AgentWorkState,
  BRAKE_WINDOW_MS,
  type DispatchPlan,
  OUT_STATUSES,
  WAITING_STATUSES,
  type WaitingWork,
  workLine,
  type WorkSubject,
} from "@modules/ai-actions/domain/value-object/agent-dispatch";
import { ConflictError } from "@shared/error";
import { labelsOfWorks } from "./agent-work-labels";

/** Read at a time: more than goes at once, so what cannot go now does not hide
 *  what can. */
const DUE_LIMIT = 100;
/** Events of a work on the screen. */
const SHOWN_EVENTS = 5;
/** Actions of a work on the screen. */
const SHOWN_ACTIONS = 20;
/** Taken and not finished this many times, it is given up. */
export const MAX_TAKES = 3;
const TOO_OLD_MS = 7 * 24 * 60 * 60 * 1000;

const OPEN: AgentWorkState[] = [...WAITING_STATUSES, ...OUT_STATUSES];

const withEvents = {
  events: {
    select: {
      event: {
        select: { id: true, type: true, payload: true, occurred_at: true },
      },
    },
    orderBy: [{ event: { seq: "asc" } }, { event: { ordinal: "asc" } }],
    take: SHOWN_EVENTS,
  },
  actions: {
    select: { id: true, title: true, status: true },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
    take: SHOWN_ACTIONS,
  },
} satisfies Prisma.agent_workInclude;

type WorkRow = Prisma.agent_workGetPayload<{ include: typeof withEvents }>;

const deliveryEventId = (
  row: Pick<WorkRow, "id" | "subject_type" | "subject_id">,
): string =>
  row.subject_type === "action" ? `${row.subject_id}:decided` : row.id;

/** A work is of who reads something of what it tells. The answer to a request
 *  is its agent's. */
const readableBy = (modules: readonly PlatformFeature[]): Prisma.Sql => {
  const { types, channels } = new EventReader(modules);
  return Prisma.sql`(subject_type = 'action'
    OR event_types && ${[...types]}::text[] AND CASE subject_type
      WHEN 'chat' THEN EXISTS (
        SELECT 1 FROM chat c
        WHERE c.id = subject_id AND c.type::text = ANY(${[...channels]}::text[]))
      WHEN 'device' THEN EXISTS (
        SELECT 1 FROM device d
        WHERE d.id = subject_id AND d.type::text = ANY(${[...channels]}::text[]))
      ELSE true END)`;
};

/** The agent will not hear of its chats that wait in these devices (`works`:
 *  `agent_id`, `device_id`): they were told to nobody, so they are told again,
 *  now by the URL of the device. Locked in the order of their ids, as every
 *  write of several chats. */
const untellWaiting = (works: Prisma.Sql): Prisma.Sql => Prisma.sql`
  UPDATE chat SET announced_at = NULL
  FROM (
    SELECT c.id FROM chat c
    WHERE c.announced_at IS NOT NULL
      AND (c.assignee_agent_id, c.device_id) IN (${works})
    ORDER BY c.id FOR UPDATE) untold
  WHERE chat.id = untold.id`;

/** What the agent may end: what it has or had, and what went back to the
 *  queue because it took too long. */
const mayFinish = ({ status, via }: { status: string; via: string | null }) =>
  ["sending", "delivered", "no_answer", "failed"].includes(status) ||
  (status === "queued" && via === "pull");

/** The columns keep what the CHECKs allow. */
const subjectOf = (row: {
  subject_type: string;
  subject_id: string;
}): WorkSubject => ({
  type: row.subject_type as AgentWorkSubjectType,
  id: row.subject_id,
});

@injectable()
export class PrismaAgentWorksRepository implements IAgentWorksRepository {
  private async run<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /** Another work of the subject got there first (`agent_work_out_key`). */
  private async unlessTaken(give: () => Promise<boolean>): Promise<boolean> {
    try {
      return await this.run(give);
    } catch (error) {
      if (error instanceof ConflictError) return false;
      throw error;
    }
  }

  list(
    { accountId, agentId }: AgentQueueRef,
    { open, cursor, limit, modules }: AgentWorkFilter,
  ): Promise<{ items: AgentWork[]; hasMore: boolean }> {
    return this.run(async () => {
      const readable =
        modules &&
        (await prisma.$queryRaw<{ id: string }[]>`
          SELECT id FROM agent_work
          WHERE account_id = ${accountId} AND agent_id = ${agentId}
            AND ${readableBy(modules)}
            ${open === undefined ? Prisma.empty : Prisma.sql`AND (status = ANY(${OPEN}::text[])) = ${open}`}
            ${cursor ? Prisma.sql`AND (created_at, id) < (${cursor.createdAt}::timestamp, ${cursor.id})` : Prisma.empty}
          ORDER BY created_at DESC, id DESC
          LIMIT ${limit + 1}`);
      const rows = await prisma.agent_work.findMany({
        where: {
          account_id: accountId,
          agent_id: agentId,
          ...(readable && { id: { in: readable.map(({ id }) => id) } }),
          ...(open !== undefined && {
            status: open ? { in: OPEN } : { notIn: OPEN },
          }),
          ...(cursor && {
            OR: [
              { created_at: { lt: cursor.createdAt } },
              { created_at: cursor.createdAt, id: { lt: cursor.id } },
            ],
          }),
        },
        include: withEvents,
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: limit + 1,
      });
      return {
        items: await this.toEntities(accountId, rows.slice(0, limit), modules),
        hasMore: rows.length > limit,
      };
    });
  }

  findById(
    { accountId, agentId }: AgentQueueRef,
    id: string,
    modules?: readonly PlatformFeature[],
  ): Promise<AgentWork | null> {
    return this.run(async () => {
      const row = await prisma.agent_work.findFirst({
        where: { id, account_id: accountId, agent_id: agentId },
        include: withEvents,
      });
      const [work] = row
        ? await this.toEntities(accountId, [row], modules)
        : [];
      return work ?? null;
    });
  }

  /** During retries the current attempt lives on the delivery. Read just
   *  those counters for this page, never the body or the destination. */
  private async pendingAttempts(accountId: string, rows: WorkRow[]) {
    const sending = rows.filter((row) => row.status === "sending");
    if (!sending.length) return null;
    const deliveries = await prisma.webhook_delivery.findMany({
      where: {
        agent: { account_id: accountId },
        agent_id: sending[0]!.agent_id,
        event_id: { in: sending.map(deliveryEventId) },
        status: "PENDING",
      },
      select: {
        event_id: true,
        attempts: true,
        next_attempt_at: true,
        last_error: true,
      },
    });
    return new Map(
      deliveries.map((delivery) => [delivery.event_id!, delivery]),
    );
  }

  private async toEntities(
    accountId: string,
    rows: WorkRow[],
    modules?: readonly PlatformFeature[],
  ): Promise<AgentWork[]> {
    const [labels, pending] = await Promise.all([
      labelsOfWorks(accountId, rows.map(subjectOf), modules),
      this.pendingAttempts(accountId, rows),
    ]);
    const reader = modules && new EventReader(modules);
    return rows.map((row) => {
      const attempt = pending?.get(deliveryEventId(row));
      return new AgentWork({
        id: row.id,
        subject: subjectOf(row),
        label: labels.get(row.subject_id) ?? null,
        state: row.status as AgentWorkState,
        events: row.events
          .map(({ event }) => ({
            id: event.id,
            type: event.type as AccountEventType,
            payload: event.payload as unknown as AccountEventRecord["payload"],
            occurredAt: event.occurred_at,
          }))
          .filter((event) => !reader || reader.reads(event))
          .map(({ payload: _, ...event }) => event),
        eventTypes: (row.event_types as AccountEventType[]).filter(
          (type) => !reader || reader.types.includes(type),
        ),
        eventCount: row.event_count,
        dueAt: attempt?.next_attempt_at ?? row.due_at,
        attempts: attempt?.attempts ?? row.attempts,
        error: attempt?.attempts ? attempt.last_error : row.error,
        summary: row.summary,
        actions: row.actions.map(({ status, ...action }) => ({
          ...action,
          status: status.toLowerCase() as AiActionStatus,
        })),
        createdAt: row.created_at,
        deliveredAt: row.delivered_at,
        finishedAt: row.finished_at,
        confirmedAt: row.confirmed_at,
        via: row.via as "pull" | "webhook" | null,
        requiresConfirmation: row.requires_confirmation,
      });
    });
  }

  count({
    accountId,
    agentId,
  }: AgentQueueRef): Promise<{ waiting: number; withAgent: number }> {
    return this.run(async () => {
      const rows = await prisma.agent_work.groupBy({
        by: ["status"],
        where: {
          account_id: accountId,
          agent_id: agentId,
          status: { in: OPEN },
        },
        _count: { _all: true },
      });
      const total = rows.reduce((sum, row) => sum + row._count._all, 0);
      const withAgent =
        rows.find(({ status }) => status === "delivered")?._count._all ?? 0;
      return { waiting: total - withAgent, withAgent };
    });
  }

  eventIds(
    { accountId, agentId }: AgentQueueRef,
    id: string,
  ): Promise<string[]> {
    return this.run(async () => {
      const rows = await prisma.agent_work_event.findMany({
        where: {
          work_id: id,
          work: { account_id: accountId, agent_id: agentId },
        },
        select: { event_id: true },
        orderBy: [{ event: { seq: "asc" } }, { event: { ordinal: "asc" } }],
        take: MAX_WORK_EVENTS,
      });
      return rows.map((row) => row.event_id);
    });
  }

  eventPage(
    { accountId, agentId }: AgentQueueRef,
    workId: string,
    after: number,
    limit: number,
    modules?: readonly PlatformFeature[],
  ) {
    return this.run(async () => {
      const work = await prisma.agent_work.findFirst({
        where: {
          id: workId,
          account_id: accountId,
          agent_id: agentId,
          agent: { deleted_at: null },
          account: { deleted_at: null },
        },
        select: {
          event_count: true,
          subject_type: true,
          _count: { select: { events: true } },
          account: { select: { features: { select: { key: true } } } },
        },
      });
      if (!work) return null;
      const enabled = normalizeSeatFeatures(
        work.account.features.map((f) => f.key),
      );
      const reader = new EventReader(
        enabled.filter((key) => !modules || modules.includes(key)),
      );
      // Apply scope BEFORE LIMIT. Otherwise an inaccessible page can hide
      // accessible rows that come after it.
      const rows = await prisma.$queryRaw<
        { id: string; seq: number; visible: number }[]
      >`
        SELECT e.id, e.seq, (count(*) OVER ())::int AS visible FROM agent_work_event we
        JOIN account_event e ON e.id=we.event_id
        WHERE we.work_id=${workId} AND e.account_id=${accountId}
          AND e.seq > ${after} AND e.type = ANY(${[...reader.types]}::text[])
          AND COALESCE(e.payload->>'channel' = ANY(${[...reader.channels]}::text[]),true)
        ORDER BY e.seq LIMIT ${limit + 1}`;
      const missing =
        work.subject_type === "action"
          ? 0
          : Math.max(0, work.event_count - work._count.events);
      return {
        ids: rows.slice(0, limit).map((row) => row.id),
        nextAfter: rows.length > limit ? rows[limit - 1]!.seq : null,
        incomplete: missing > 0,
        remaining: (rows[0]?.visible ?? 0) + missing,
      };
    });
  }

  executions(
    { accountId, agentId }: AgentQueueRef,
    workId: string,
    limit: number,
    cursor?: { at: Date; id: string },
  ) {
    return this.run(async () => {
      const work = await prisma.agent_work.findFirst({
        where: {
          id: workId,
          account_id: accountId,
          agent_id: agentId,
          agent: { deleted_at: null },
        },
        select: {
          actions: {
            where: {
              account_id: accountId,
              agent_id: agentId,
              ...(cursor && {
                OR: [
                  { created_at: { gt: cursor.at } },
                  { created_at: cursor.at, id: { gt: cursor.id } },
                ],
              }),
            },
            select: { id: true, title: true, status: true, created_at: true },
            orderBy: [{ created_at: "asc" }, { id: "asc" }],
            take: limit,
          },
        },
      });
      return (
        work?.actions.map((row) => ({
          id: row.id,
          title: row.title,
          status: row.status.toLowerCase() as AiActionStatus,
          createdAt: row.created_at.toISOString(),
        })) ?? null
      );
    });
  }

  attempts(
    { accountId, agentId }: AgentQueueRef,
    workId: string,
    limit: number,
    cursor?: { at: Date; id: string },
  ) {
    return this.run(async () => {
      const work = await prisma.agent_work.findFirst({
        where: {
          id: workId,
          account_id: accountId,
          agent_id: agentId,
          agent: { deleted_at: null },
        },
        select: { id: true, subject_type: true, subject_id: true },
      });
      if (!work) return null;
      const rows = await prisma.delivery_attempt.findMany({
        where: {
          account_id: accountId,
          destination_id: agentId,
          AND: [
            {
              OR: [
                { destination: "agent", event_id: deliveryEventId(work) },
                { destination: "pull", event_id: workId },
              ],
            },
            ...(cursor
              ? [
                  {
                    OR: [
                      { started_at: { lt: cursor.at } },
                      { started_at: cursor.at, id: { lt: cursor.id } },
                    ],
                  },
                ]
              : []),
          ],
        },
        orderBy: [{ started_at: "desc" }, { id: "desc" }],
        take: limit,
      });
      return rows.map((r): AgentAttemptDTO => ({
        id: r.id,
        via: r.destination === "pull" ? "pull" : "webhook",
        attempt: r.attempt,
        outcome: r.outcome as AgentAttemptDTO["outcome"],
        httpCode: r.http_code,
        error: r.error,
        startedAt: r.started_at.toISOString(),
        finishedAt: r.finished_at?.toISOString() ?? null,
        nextAt: r.next_at?.toISOString() ?? null,
      }));
    });
  }

  addAnswer(
    { accountId, agentId }: AgentQueueRef,
    actionId: string,
  ): Promise<boolean> {
    return this.run(async () => {
      const { count } = await prisma.agent_work.createMany({
        data: {
          account_id: accountId,
          agent_id: agentId,
          subject_type: "action",
          subject_id: actionId,
          status: "queued",
          event_count: 1,
          event_types: ["action.decided"],
          due_at: new Date(),
        },
        // `agent_work_action_key`.
        skipDuplicates: true,
      });
      return count > 0;
    });
  }

  state(
    { accountId, agentId }: AgentQueueRef,
    now: Date,
    reader?: readonly PlatformFeature[],
  ): Promise<AgentQueueState | null> {
    return this.run(async () => {
      const agent = await prisma.agent.findFirst({
        where: {
          id: agentId,
          account_id: accountId,
          active: true,
          deleted_at: null,
          queue_paused_at: null,
          account: hasModules("AI_ACTIONS", "MCP"),
        },
        select: {
          account: { select: { features: { select: { key: true } } } },
        },
      });
      if (!agent) return null;
      const modules =
        reader ??
        normalizeSeatFeatures(agent.account.features.map(({ key }) => key));
      const mine = Prisma.sql`account_id = ${accountId} AND agent_id = ${agentId}`;
      const waiting = Prisma.sql`status IN ('gathering', 'held', 'queued')`;
      const [due, [next], out] = await Promise.all([
        prisma.$queryRaw<
          {
            id: string;
            subject_type: string;
            subject_id: string;
            status: string;
            event_count: number;
            event_types: AccountEventType[];
          }[]
        >`
          SELECT id, subject_type, subject_id, status, event_count, event_types
          FROM agent_work
          WHERE ${mine} AND ${waiting} AND due_at <= ${now}
            AND ${readableBy(modules)}
          ORDER BY (status = 'queued') DESC, due_at, id
          LIMIT ${DUE_LIMIT}`,
        prisma.$queryRaw<{ due_at: Date | null }[]>`
          SELECT min(due_at) AS due_at FROM agent_work
          WHERE ${mine} AND ${waiting} AND due_at > ${now}
            AND ${readableBy(modules)}`,
        prisma.agent_work.findMany({
          where: {
            account_id: accountId,
            agent_id: agentId,
            status: { in: [...OUT_STATUSES] },
          },
          select: { subject_type: true, subject_id: true },
        }),
      ]);
      const given =
        due.length === 0
          ? []
          : await prisma.$queryRaw<
              {
                subject_type: string;
                subject_id: string;
                event_types: AccountEventType[];
                sent_at: Date;
              }[]
            >`
              SELECT subject_type, subject_id, event_types, sent_at
              FROM agent_work
              WHERE ${mine}
                AND sent_at > ${new Date(now.getTime() - BRAKE_WINDOW_MS)}
                AND (subject_type = 'batch' OR (subject_type, subject_id) IN (
                  SELECT * FROM unnest(
                    ${due.map((row) => row.subject_type)}::text[],
                    ${due.map((row) => row.subject_id)}::text[])))`;
      return {
        modules,
        due: due.map((row) => ({
          id: row.id,
          subject: subjectOf(row),
          isClosed: row.status === "queued",
          eventCount: row.event_count,
          eventTypes: row.event_types,
        })),
        nextDueAt: next?.due_at ?? null,
        out: out.map(subjectOf),
        given: given.map((row) => ({
          subject: subjectOf(row),
          eventTypes: row.event_types,
          at: row.sent_at,
        })),
      };
    });
  }

  async hold(queue: AgentQueueRef, held: DispatchPlan["hold"]): Promise<void> {
    await this.run(async () => {
      for (const { work, until } of held) {
        await prisma.agent_work.updateMany({
          where: {
            // As it was read: somebody may have written meanwhile.
            ...this.asRead(queue, work),
            status: { in: ["gathering", "held"] },
          },
          data: {
            status: "held",
            due_at: until,
            error: "loop" satisfies AgentWorkStop,
          },
        });
      }
    });
  }

  /** Only as it was read: an event that came meanwhile is in none of its
   *  copies, and would be lost. */
  private asRead(
    { accountId, agentId }: AgentQueueRef,
    { id, eventCount }: WaitingWork,
  ): Prisma.agent_workWhereInput {
    return {
      id,
      account_id: accountId,
      agent_id: agentId,
      status: { in: [...WAITING_STATUSES] },
      event_count: eventCount,
    };
  }

  send(
    queue: AgentQueueRef,
    work: WaitingWork,
    message: AgentQueueMessage,
  ): Promise<boolean> {
    return this.unlessTaken(() =>
      prisma.$transaction(async (tx) => {
        const dispatchId = crypto.randomUUID();
        const [reserved] = await tx.agent_work.updateManyAndReturn({
          select: { attempts: true, cycle: true },
          where: { ...this.asRead(queue, work), attempts: { lt: MAX_TAKES } },
          data: {
            status: "sending",
            via: "webhook",
            dispatch_id: dispatchId,
            sent_at: new Date(),
            expires_at: null,
            error: null,
          },
        });
        if (!reserved) return false;
        await queueAgentDelivery(tx, {
          ...reserved,
          dispatchId,
          agentId: queue.agentId,
          line: workLine(work.subject),
          eventId: message.eventId,
          type: message.type,
          body: message,
        });
        return true;
      }),
    );
  }

  take(
    queue: AgentQueueRef,
    work: WaitingWork,
    expiresAt: Date,
  ): Promise<boolean> {
    return this.unlessTaken(async () => {
      const now = new Date();
      const { count } = await prisma.agent_work.updateMany({
        where: { ...this.asRead(queue, work), attempts: { lt: MAX_TAKES } },
        data: {
          status: "delivered",
          via: "pull",
          sent_at: now,
          delivered_at: now,
          expires_at: expiresAt,
          attempts: { increment: 1 },
          error: null,
        },
      });
      return count > 0;
    });
  }

  settle(
    { accountId, agentId }: AgentQueueRef,
    id: string,
    outcome: WorkOutcome,
    attempts: number,
    {
      cycle,
      gone,
      max,
      dispatchId,
    }: { cycle: number; dispatchId: string | null; gone: boolean; max: number },
  ): Promise<boolean | "gone" | "failures"> {
    const now = new Date();
    const data: Prisma.agent_workUpdateManyMutationInput =
      outcome.state === "done"
        ? { delivered_at: now, finished_at: now }
        : outcome.state === "delivered"
          ? { delivered_at: now, expires_at: outcome.expiresAt }
          : outcome.state === "failed"
            ? { finished_at: now, error: outcome.error }
            : { due_at: now };
    return this.run(() =>
      prisma.$transaction(async (tx) => {
        const { count } = await tx.agent_work.updateMany({
          where: {
            id,
            account_id: accountId,
            agent_id: agentId,
            status: "sending",
            cycle,
            dispatch_id: dispatchId,
            attempts: { lte: attempts },
          },
          data:
            outcome.state === "queued" && attempts >= MAX_TAKES
              ? {
                  status: "failed",
                  attempts,
                  error: "never_finished",
                  finished_at: now,
                }
              : { ...data, status: outcome.state, attempts },
        });
        if (!count) return false;
        const where = { id: agentId, account_id: accountId, deleted_at: null };
        if (outcome.state === "failed") {
          await tx.agent.updateMany({
            where,
            data: { dead_in_a_row: { increment: 1 } },
          });
          const reason = gone ? "gone" : "failures";
          const paused = await tx.agent.updateMany({
            where: {
              ...where,
              queue_paused_at: null,
              ...(!gone && { dead_in_a_row: { gte: max } }),
            },
            data: { queue_paused_at: now, queue_pause_reason: reason },
          });
          if (paused.count) return reason;
        } else if (outcome.state !== "queued") {
          await tx.agent.updateMany({
            where: { ...where, dead_in_a_row: { gt: 0 } },
            data: { dead_in_a_row: 0 },
          });
        }
        return true;
      }),
    );
  }

  finish(
    { accountId, agentId }: AgentQueueRef,
    id: string,
    summary: string | null,
  ): Promise<boolean> {
    return this.run(() =>
      prisma.$transaction(async (tx) => {
        // Locked: the line of the webhook may be settling it right now.
        const [row] = await tx.$queryRaw<
          {
            status: string;
            via: string | null;
            summary: string | null;
            confirmed_at: Date | null;
            subject_type: string;
            subject_id: string;
          }[]
        >`
          SELECT status, via, summary, confirmed_at, subject_type, subject_id FROM agent_work
          WHERE id = ${id} AND account_id = ${accountId}
            AND agent_id = ${agentId}
          FOR UPDATE`;
        if (!row) return false;
        const where = { id, account_id: accountId, agent_id: agentId };
        if (row.status === "done") {
          // Done when its URL accepted it: only what it did is missing.
          if (row.confirmed_at && (!summary || row.summary)) return false;
          await tx.agent_work.updateMany({
            where,
            data: {
              confirmed_at: row.confirmed_at ?? new Date(),
              summary: row.summary ?? summary,
            },
          });
          return true;
        }
        if (!mayFinish(row)) return false;
        await tx.agent_work.updateMany({
          where,
          data: {
            status: "done",
            confirmed_at: new Date(),
            finished_at: new Date(),
            summary,
            error: null,
          },
        });
        // Accepted, and answered before it was saved so: it must not go again.
        if (row.status === "sending") {
          await dropAgentDeliveries(tx, agentId, workLine(subjectOf(row)));
        }
        return true;
      }),
    );
  }

  resend({ accountId, agentId }: AgentQueueRef, id: string): Promise<boolean> {
    return this.run(async () => {
      const { count } = await prisma.agent_work.updateMany({
        where: {
          id,
          account_id: accountId,
          agent_id: agentId,
          status: { in: [...RESENDABLE] },
        },
        data: {
          status: "queued",
          due_at: new Date(),
          attempts: 0,
          cycle: { increment: 1 },
          error: null,
          delivered_at: null,
          expires_at: null,
          confirmed_at: null,
          requires_confirmation: null,
          finished_at: null,
        },
      });
      return count > 0;
    });
  }

  async discard(
    { accountId, agentId }: AgentQueueRef,
    why: AgentWorkStop,
  ): Promise<void> {
    await this.run(() =>
      prisma.$transaction(async (tx) => {
        const discarded = await tx.agent_work.updateManyAndReturn({
          where: {
            account_id: accountId,
            agent_id: agentId,
            status: { in: [...WAITING_STATUSES, "sending"] },
          },
          data: { status: "discarded", finished_at: new Date(), error: why },
          select: { subject_type: true, subject_id: true },
        });
        const deviceIds = discarded.flatMap((work) =>
          work.subject_type === "device" ? [work.subject_id] : [],
        );
        if (deviceIds.length > 0) {
          await tx.$executeRaw(
            untellWaiting(
              Prisma.sql`SELECT ${agentId}, unnest(${deviceIds}::text[])`,
            ),
          );
        }
        await dropAgentDeliveries(tx, agentId);
      }),
    );
  }

  async expire(now: Date, queue?: AgentQueueRef): Promise<void> {
    const mine = queue
      ? Prisma.sql`AND account_id = ${queue.accountId} AND agent_id = ${queue.agentId}`
      : Prisma.empty;
    await this.run(
      () => prisma.$executeRaw`
        UPDATE agent_work SET
          status = CASE WHEN status='queued' THEN 'failed' WHEN via = 'webhook' THEN 'no_answer'
                        WHEN attempts >= ${MAX_TAKES} THEN 'failed'
                        ELSE 'queued' END,
          error = CASE WHEN (status='queued' OR via = 'pull') AND attempts >= ${MAX_TAKES}
                       THEN 'never_finished' END,
          finished_at = CASE WHEN via = 'webhook' OR attempts >= ${MAX_TAKES}
                             THEN ${now}::timestamp END,
          due_at = CASE WHEN via = 'pull' THEN ${now}::timestamp ELSE due_at END,
          updated_at = ${now}
        WHERE ((status = 'delivered' AND expires_at <= ${now}) OR (status='queued' AND attempts>=${MAX_TAKES})) ${mine}`,
    );
  }

  async discardStale(now: Date): Promise<void> {
    const old = new Date(now.getTime() - TOO_OLD_MS);
    await this.run(
      () => prisma.$executeRaw`
        WITH gone AS (
          UPDATE agent_work w SET status = 'discarded', finished_at = ${now},
            updated_at = ${now},
            error = CASE
              WHEN NOT g.active OR g.deleted_at IS NOT NULL THEN 'agent_off'
              WHEN g.queue_paused_at IS NOT NULL THEN 'paused'
              WHEN on_now.modules < 2 THEN 'module_off'
              ELSE 'too_old' END
          FROM agent g
          JOIN account a ON a.id = g.account_id
          CROSS JOIN LATERAL (
            SELECT count(*) AS modules FROM account_feature f
            WHERE f.account_id = g.account_id AND f.key IN ('AI_ACTIONS', 'MCP')
              AND a.deleted_at IS NULL) AS on_now
          WHERE g.id = w.agent_id
            AND w.status IN ('gathering', 'held', 'queued', 'sending')
            AND w.due_at <= ${now}
            AND (NOT g.active OR g.deleted_at IS NOT NULL
              OR g.queue_paused_at IS NOT NULL OR on_now.modules < 2
              OR w.due_at <= ${old})
          RETURNING w.agent_id, w.subject_type, w.subject_id,
            CASE WHEN w.subject_type = 'action' THEN w.subject_id || ':decided'
                 ELSE w.id END AS event_id),
        untold AS (${untellWaiting(Prisma.sql`
          SELECT agent_id, subject_id FROM gone WHERE subject_type = 'device'`)})
        DELETE FROM webhook_delivery d USING gone
        WHERE d.agent_id = gone.agent_id AND d.event_id = gone.event_id
          AND d.status = 'PENDING'`,
    );
  }

  listUnsettled(
    before: Date,
    limit: number,
    afterId?: string,
  ): Promise<UnsettledWork[]> {
    return this.run(async () => {
      const rows = await prisma.$queryRaw<
        {
          account_id: string;
          agent_id: string;
          id: string;
          cycle: number;
          dispatch_id: string | null;
          attempts: number | null;
          status: string | null;
          last_status_code: number | null;
          last_error: string | null;
        }[]
      >`
        SELECT w.account_id, w.agent_id, w.id,w.cycle,w.dispatch_id, GREATEST(d.attempts, prior.attempt,w.attempts) AS attempts,
          COALESCE(d.status::text,CASE WHEN prior.outcome='accepted' THEN 'DELIVERED' ELSE prior.outcome END) AS status,
          coalesce(d.last_status_code,prior.http_code) AS last_status_code,
          COALESCE(d.last_error, prior.error,prior.outcome) AS last_error
        FROM agent_work w
        LEFT JOIN LATERAL (
          SELECT * FROM webhook_delivery
          WHERE agent_id = w.agent_id AND cycle=w.cycle AND dispatch_id IS NOT DISTINCT FROM w.dispatch_id
            AND event_id = CASE WHEN w.subject_type = 'action' THEN w.subject_id || ':decided' ELSE w.id END
          ORDER BY updated_at DESC LIMIT 1) d ON true
        LEFT JOIN LATERAL (
          SELECT attempt, outcome,http_code,error FROM delivery_attempt
          WHERE account_id = w.account_id AND destination_id = w.agent_id
            AND destination = 'agent' AND (cycle=w.cycle OR cycle IS NULL) AND (attempt>0 OR outcome='expired')
            AND event_id = CASE WHEN w.subject_type = 'action' THEN w.subject_id || ':decided' ELSE w.id END
            AND started_at >= w.sent_at AND d.id IS NULL
          ORDER BY attempt DESC,started_at DESC,id DESC LIMIT 1) prior ON true
        WHERE w.status = 'sending' AND w.sent_at <= ${before} AND w.id > ${afterId ?? ""}
          AND (d.id IS NULL
            OR (d.status <> 'PENDING' AND d.updated_at <= ${before}))
        ORDER BY w.id LIMIT ${limit}`;
      return rows.map((row) => ({
        accountId: row.account_id,
        agentId: row.agent_id,
        workId: row.id,
        cycle: row.cycle,
        dispatchId: row.dispatch_id,
        attempts: row.attempts ?? 0,
        failure:
          row.status === "DELIVERED"
            ? null
            : {
                // With no delivery at all nothing was tried: it waits again.
                error: row.status ? (row.last_error ?? "http_error") : NO_URL,
                statusCode: row.last_status_code,
              },
      }));
    });
  }

  withWork(
    now: Date,
    limit: number,
    after?: AgentQueueRef,
  ): Promise<AgentQueueRef[]> {
    return this.run(async () => {
      const rows = await prisma.$queryRaw<
        { account_id: string; agent_id: string }[]
      >`
        SELECT DISTINCT w.account_id, w.agent_id
        FROM agent_work w JOIN agent g ON g.id = w.agent_id
        WHERE w.status IN ('gathering', 'held', 'queued') AND w.due_at <= ${now}
          AND g.response_webhook_url IS NOT NULL
          AND (w.account_id,w.agent_id)>(${after?.accountId ?? ""},${after?.agentId ?? ""})
        ORDER BY w.account_id,w.agent_id LIMIT ${limit}`;
      return rows.map((row) => ({
        accountId: row.account_id,
        agentId: row.agent_id,
      }));
    });
  }
}
