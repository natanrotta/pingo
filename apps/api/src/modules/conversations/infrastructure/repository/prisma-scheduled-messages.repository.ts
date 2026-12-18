import { activeDevice } from "@core/database/account-features";
import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { Prisma } from "@generated/prisma/client";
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

type Row = Prisma.scheduled_messageGetPayload<object>;

const toEntity = (row: Row): ScheduledMessage =>
  new ScheduledMessage({
    id: row.id,
    accountId: row.account_id,
    chatId: row.chat_id,
    deviceId: row.device_id,
    createdByUserId: row.created_by_user_id,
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

/** No job is sending it: never claimed, or its lease ran out. */
const enabled: Prisma.scheduled_messageWhereInput = {
  chat: { device: activeDevice("INBOX", "SCHEDULED_MESSAGES") },
};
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
            created_by_user_id: data.createdByUserId,
            body: data.body,
            scheduled_at: data.scheduledAt,
          },
        });
        return toEntity(row);
      }),
    );
  }

  findById(accountId: string, id: string): Promise<ScheduledMessage | null> {
    return run(async () => {
      const row = await prisma.scheduled_message.findFirst({
        where: { id, account_id: accountId },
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
        orderBy: [{ scheduled_at: "asc" }, { id: "asc" }],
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
            status: "SCHEDULED",
            error: null,
            claimed_at: null,
          },
        });
        if (count === 0) return "not_editable";
        const row = await tx.scheduled_message.findFirst({
          where: { id, account_id: accountId },
        });
        return row ? toEntity(row) : "not_found";
      }),
    );
  }

  cancel(accountId: string, id: string, now: Date): Promise<boolean> {
    return run(async () => {
      const { count } = await prisma.scheduled_message.updateMany({
        where: {
          id,
          account_id: accountId,
          status: { in: ["SCHEDULED", "FAILED"] },
          ...notBeingSent(now),
        },
        data: { status: "CANCELED", error: null, claimed_at: null },
      });
      return count === 1;
    });
  }

  claimDueInternal(
    id: string,
    scheduledAt: Date,
    now: Date,
  ): Promise<ScheduledMessageClaim> {
    return run(() =>
      prisma.$transaction(async (tx) => {
        // A schedule belongs to its creator. A revoked seat must not send,
        // including when the worker is restarting an expired lease.
        const eligible = await tx.$queryRaw<{ id: string }[]>`
        SELECT m.id FROM scheduled_message s
        JOIN device d ON d.id=s.device_id AND d.account_id=s.account_id
        JOIN account_membership m ON m.user_id=s.created_by_user_id AND m.account_id=s.account_id
        JOIN "user" u ON u.id=m.user_id
        WHERE s.id=${id} AND s.status='SCHEDULED' AND m.deleted_at IS NULL
          AND u.status='ACTIVE' AND u.deleted_at IS NULL
          AND (m.role='ADMIN' OR NOT EXISTS (
            SELECT 1 FROM unnest(ARRAY['INBOX','SCHEDULED_MESSAGES',
              CASE WHEN d.type='WHATSAPP' THEN 'WHATSAPP_QR' ELSE d.type::text END]) AS required(key)
            WHERE NOT EXISTS (SELECT 1 FROM account_membership_feature f
              WHERE f.account_id=m.account_id AND f.membership_id=m.id AND f.key=required.key)
          ))
        FOR SHARE OF m`;
        if (!eligible.length) return null;
        const due = {
          id,
          status: "SCHEDULED",
          scheduled_at: scheduledAt,
          ...enabled,
        } as const;
        const { count } = await tx.scheduled_message.updateMany({
          where: { ...due, ...notBeingSent(now) },
          data: { claimed_at: now },
        });
        const row = await tx.scheduled_message.findFirst({ where: due });
        if (!row) return null;
        const message = toEntity(row);
        if (count === 1) return { message };
        const busyUntil = message.busyUntil(now);
        // Its lease ran out between the two statements: look again at once.
        return { busyUntil: busyUntil ?? now };
      }),
    );
  }

  settleInternal(id: string, outcome: ScheduledMessageOutcome): Promise<void> {
    return run(async () => {
      await prisma.scheduled_message.updateMany({
        where: { id, status: "SCHEDULED", claimed_at: { not: null } },
        data: {
          status: outcome.status,
          message_id: outcome.status === "SENT" ? outcome.messageId : null,
          error: outcome.status === "FAILED" ? outcome.error : null,
          claimed_at: null,
        },
      });
    });
  }

  pendingInternal(
    limit: number,
    after?: { id: string; scheduledAt: Date },
  ): Promise<{ accountId: string; id: string; scheduledAt: Date }[]> {
    return run(async () => {
      const rows = await prisma.scheduled_message.findMany({
        where: {
          status: "SCHEDULED",
          ...enabled,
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
