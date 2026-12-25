import type { PlatformFeature } from "@pingo/shared-types";
import { activeDevice } from "@core/database/account-features";
import { tellScheduledMessages } from "@core/database/scheduled-message-events";
import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { Prisma } from "@generated/prisma/client";
import {
  type ChangeOrigin,
  SYSTEM_ORIGIN,
} from "@modules/activity/domain/value-object/actor";
import { ScheduledMessage } from "@modules/conversations/domain/entity/scheduled-message.entity";
import type {
  CreateScheduledMessageData,
  IScheduledMessagesRepository,
  ScheduledMessageClaim,
  ScheduledMessageOutcome,
  UpdateScheduledMessageData,
  UpdateScheduledMessageResult,
} from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";
import { SCHEDULED_MESSAGE_LEASE_MS } from "@modules/conversations/domain/value-object/scheduled-message-status";
import { ErrorCodes } from "@shared/error/error-codes";

const withAuthor = {
  created_by: { select: { id: true, name: true } },
  agent: { select: { id: true, name: true, color: true } },
} satisfies Prisma.scheduled_messageInclude;

type Row = Prisma.scheduled_messageGetPayload<{ include: typeof withAuthor }>;

const toEntity = (row: Row): ScheduledMessage =>
  new ScheduledMessage({
    id: row.id,
    accountId: row.account_id,
    chatId: row.chat_id,
    deviceId: row.device_id,
    // The database keeps exactly one of the two.
    author: row.agent
      ? { type: "agent", ...row.agent }
      : { type: "user", ...row.created_by! },
    cancelOnReply: row.cancel_on_reply,
    body: row.body,
    scheduledAt: row.scheduled_at,
    status: row.status,
    messageId: row.message_id,
    error: row.error,
    claimedAt: row.claimed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

const run = async <T>(work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    throw mapPrismaError(error);
  }
};

/** The account may send it now. */
const enabled = (
  ...more: PlatformFeature[]
): Prisma.scheduled_messageWhereInput => ({
  chat: { device: activeDevice("INBOX", "SCHEDULED_MESSAGES", ...more) },
});
/** No job is sending it: never claimed, or its lease ran out. */
const notBeingSent = (now: Date): Prisma.scheduled_messageWhereInput => ({
  OR: [
    { claimed_at: null },
    {
      claimed_at: { lte: new Date(now.getTime() - SCHEDULED_MESSAGE_LEASE_MS) },
    },
  ],
});

/** Serializes the writes that count a chat's waiting messages, until the
 *  commit. Other chats are not held. */
const lockSchedule = (
  tx: Prisma.TransactionClient,
  chatId: string,
): Promise<unknown> =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`scheduled-message:${chatId}`}, 0))`;

const countWaiting = (
  tx: Prisma.TransactionClient,
  accountId: string,
  chatId: string,
  exceptId?: string,
): Promise<number> =>
  tx.scheduled_message.count({
    where: {
      account_id: accountId,
      chat_id: chatId,
      status: "SCHEDULED",
      ...(exceptId !== undefined && { id: { not: exceptId } }),
    },
  });

/** The seat of the member who scheduled it, held until the commit: a revoked
 *  one must not send, not even when the job restarts after a lost send. */
const seatHolds = async (
  tx: Prisma.TransactionClient,
  id: string,
): Promise<boolean> => {
  const seats = await tx.$queryRaw<{ id: string }[]>`
    SELECT m.id FROM scheduled_message s
    JOIN device d ON d.id=s.device_id AND d.account_id=s.account_id
    JOIN account_membership m ON m.user_id=s.created_by_user_id AND m.account_id=s.account_id
    JOIN "user" u ON u.id=m.user_id
    WHERE s.id=${id} AND m.deleted_at IS NULL
      AND u.status='ACTIVE' AND u.deleted_at IS NULL
      AND (m.role='ADMIN' OR NOT EXISTS (
        SELECT 1 FROM unnest(ARRAY['INBOX','SCHEDULED_MESSAGES',
          CASE WHEN d.type='WHATSAPP' THEN 'WHATSAPP_QR' ELSE d.type::text END]) AS required(key)
        WHERE NOT EXISTS (SELECT 1 FROM account_membership_feature f
          WHERE f.account_id=m.account_id AND f.membership_id=m.id AND f.key=required.key)
      ))
    FOR SHARE OF m`;
  return seats.length > 0;
};

/** What an agent does with one, nobody at the dashboard did: whoever has the
 *  chat open reads its list again. */
const refreshDashboard = async (
  tx: Prisma.TransactionClient,
  row: {
    account_id: string;
    device_id: string;
    chat_id: string;
    created_by_agent_id: string | null;
  },
): Promise<void> => {
  if (row.created_by_agent_id === null) return;
  await tx.$queryRaw`SELECT live_event(${row.account_id}, 'chat.updated', ${row.device_id}, ${row.chat_id}, NULL)::text`;
};

@injectable()
export class PrismaScheduledMessagesRepository implements IScheduledMessagesRepository {
  create(
    data: CreateScheduledMessageData,
    maxPerChat: number,
  ): Promise<ScheduledMessage | null> {
    return run(() =>
      prisma.$transaction(async (tx) => {
        await lockSchedule(tx, data.chatId);
        const waiting = await countWaiting(tx, data.accountId, data.chatId);
        if (waiting >= maxPerChat) return null;
        const row = await tx.scheduled_message.create({
          data: {
            account_id: data.accountId,
            chat_id: data.chatId,
            device_id: data.deviceId,
            ...(data.author.type === "agent"
              ? { created_by_agent_id: data.author.agentId }
              : { created_by_user_id: data.author.userId }),
            ai_action_id: data.aiActionId ?? null,
            body: data.body,
            scheduled_at: data.scheduledAt,
            cancel_on_reply: data.cancelOnReply,
          },
          include: withAuthor,
        });
        await refreshDashboard(tx, row);
        return toEntity(row);
      }),
    );
  }

  findById(accountId: string, id: string): Promise<ScheduledMessage | null> {
    return run(async () => {
      const row = await prisma.scheduled_message.findFirst({
        where: { id, account_id: accountId },
        include: withAuthor,
      });
      return row ? toEntity(row) : null;
    });
  }

  listOpenByChat(
    accountId: string,
    chatId: string,
  ): Promise<ScheduledMessage[]> {
    return run(async () => {
      const rows = await prisma.scheduled_message.findMany({
        where: {
          account_id: accountId,
          chat_id: chatId,
          status: { in: ["SCHEDULED", "FAILED"] },
        },
        include: withAuthor,
        orderBy: [{ scheduled_at: "asc" }, { id: "asc" }],
      });
      return rows.map(toEntity);
    });
  }

  listWaitingByAgent(
    accountId: string,
    agentId: string,
    limit: number,
  ): Promise<ScheduledMessage[]> {
    return run(async () => {
      const rows = await prisma.scheduled_message.findMany({
        where: {
          account_id: accountId,
          created_by_agent_id: agentId,
          status: "SCHEDULED",
          chat: { deleted_at: null },
        },
        include: withAuthor,
        orderBy: [{ scheduled_at: "asc" }, { id: "asc" }],
        take: limit,
      });
      return rows.map(toEntity);
    });
  }

  update(
    accountId: string,
    id: string,
    data: UpdateScheduledMessageData,
    maxPerChat: number,
    now: Date,
  ): Promise<UpdateScheduledMessageResult> {
    return run(() =>
      prisma.$transaction(async (tx) => {
        const current = await tx.scheduled_message.findFirst({
          where: { id, account_id: accountId },
        });
        if (!current) return "not_found";
        await lockSchedule(tx, current.chat_id);
        // A failed one goes back to waiting: it counts for the cap again.
        const others = await countWaiting(tx, accountId, current.chat_id, id);
        if (others >= maxPerChat) return "limit_reached";
        const { count } = await tx.scheduled_message.updateMany({
          where: {
            id,
            account_id: accountId,
            status: { in: ["SCHEDULED", "FAILED"] },
            ...notBeingSent(now),
          },
          data: {
            ...(data.body !== undefined && { body: data.body }),
            ...(data.scheduledAt !== undefined && {
              scheduled_at: data.scheduledAt,
            }),
            ...(data.cancelOnReply !== undefined && {
              cancel_on_reply: data.cancelOnReply,
            }),
            status: "SCHEDULED",
            error: null,
            claimed_at: null,
          },
        });
        if (count === 0) return "not_editable";
        const row = await tx.scheduled_message.findFirst({
          where: { id, account_id: accountId },
          include: withAuthor,
        });
        if (!row) return "not_found";
        await refreshDashboard(tx, row);
        return toEntity(row);
      }),
    );
  }

  cancel(
    accountId: string,
    id: string,
    now: Date,
    origin: ChangeOrigin | null,
  ): Promise<boolean> {
    return run(() =>
      prisma.$transaction(async (tx) => {
        const cancelFrom = (status: "SCHEDULED" | "FAILED") =>
          tx.scheduled_message.updateManyAndReturn({
            where: {
              id,
              account_id: accountId,
              status,
              ...notBeingSent(now),
            },
            data: { status: "CANCELED", error: null, claimed_at: null },
          });
        const [waiting] = await cancelFrom("SCHEDULED");
        const row = waiting ?? (await cancelFrom("FAILED"))[0];
        if (!row) return false;
        await refreshDashboard(tx, row);
        // That one failed was told when it did: taking it off is only tidying.
        if (waiting && origin) {
          await tellScheduledMessages(
            tx,
            accountId,
            [id],
            { type: "scheduled_message.canceled", reason: "canceled" },
            origin,
          );
        }
        return true;
      }),
    );
  }

  claimDueInternal(
    id: string,
    scheduledAt: Date,
    now: Date,
  ): Promise<ScheduledMessageClaim> {
    return run(() =>
      prisma.$transaction(async (tx) => {
        const due = {
          id,
          status: "SCHEDULED",
          scheduled_at: scheduledAt,
        } as const;
        const found = await tx.scheduled_message.findFirst({ where: due });
        if (!found) return null;
        // Before the claim: who removes a member holds the seat and then
        // writes here.
        const refused = await this.refusalOf(tx, found);
        const free = { ...due, ...notBeingSent(now) };
        if (refused) {
          const outcome = { status: "FAILED", error: refused } as const;
          if (await this.settle(tx, id, free, outcome)) return { refused };
        } else {
          const { count } = await tx.scheduled_message.updateMany({
            where: free,
            data: { claimed_at: now },
          });
          if (count === 1) {
            const row = await tx.scheduled_message.findFirst({
              where: due,
              include: withAuthor,
            });
            return row ? { message: toEntity(row) } : null;
          }
        }
        const busy = await tx.scheduled_message.findFirst({
          where: due,
          include: withAuthor,
        });
        // Its lease ran out between the two statements: look again at once.
        return busy
          ? { busyUntil: toEntity(busy).busyUntil(now) ?? now }
          : null;
      }),
    );
  }

  private async refusalOf(
    tx: Prisma.TransactionClient,
    {
      id,
      created_by_agent_id: agentId,
    }: { id: string; created_by_agent_id: string | null },
  ): Promise<string | null> {
    const modules: PlatformFeature[] = agentId ? ["AI_ACTIONS", "MCP"] : [];
    const isEnabled = await tx.scheduled_message.count({
      where: { id, ...enabled(...modules) },
    });
    if (isEnabled === 0) return ErrorCodes.SCHEDULED_MESSAGE_MODULE_OFF;
    if (agentId || (await seatHolds(tx, id))) return null;
    return "MEMBERSHIP_REVOKED";
  }

  settleInternal(id: string, outcome: ScheduledMessageOutcome): Promise<void> {
    return run(() =>
      prisma.$transaction(async (tx) => {
        await this.settle(
          tx,
          id,
          { status: "SCHEDULED", claimed_at: { not: null } },
          outcome,
        );
      }),
    );
  }

  private async settle(
    tx: Prisma.TransactionClient,
    id: string,
    where: Prisma.scheduled_messageWhereInput,
    outcome: ScheduledMessageOutcome,
  ): Promise<boolean> {
    const settled = await tx.scheduled_message.updateManyAndReturn({
      where: { ...where, id },
      data: {
        status: outcome.status,
        message_id: outcome.status === "SENT" ? outcome.messageId : null,
        error: outcome.status === "FAILED" ? outcome.error : null,
        claimed_at: null,
      },
      select: { account_id: true },
    });
    const [row] = settled;
    if (!row) return false;
    await tellScheduledMessages(
      tx,
      row.account_id,
      [id],
      outcome.status === "SENT"
        ? { type: "scheduled_message.sent", messageId: outcome.messageId }
        : outcome.status === "FAILED"
          ? { type: "scheduled_message.failed", reason: outcome.error }
          : { type: "scheduled_message.canceled", reason: "chat_deleted" },
      SYSTEM_ORIGIN,
    );
    return true;
  }

  pendingInternal(
    limit: number,
    after?: { id: string; scheduledAt: Date },
  ): Promise<{ accountId: string; id: string; scheduledAt: Date }[]> {
    return run(async () => {
      const rows = await prisma.scheduled_message.findMany({
        where: {
          status: "SCHEDULED",
          ...(after && {
            OR: [
              { scheduled_at: { gt: after.scheduledAt } },
              { scheduled_at: after.scheduledAt, id: { gt: after.id } },
            ],
          }),
        },
        select: { account_id: true, id: true, scheduled_at: true },
        orderBy: [{ scheduled_at: "asc" }, { id: "asc" }],
        take: limit,
      });
      return rows.map((row) => ({
        accountId: row.account_id,
        id: row.id,
        scheduledAt: row.scheduled_at,
      }));
    });
  }
}
