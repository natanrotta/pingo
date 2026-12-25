import { injectable } from "tsyringe";
import {
  type AccountEventType,
  normalizeSeatFeatures,
  type PlatformFeature,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type {
  AccountEventBatch,
  AccountFanOut,
  BatchCount,
  BatchReading,
  IAccountEventRelayRepository,
} from "@modules/webhooks/domain/repository/account-event-relay-repository.interface";

@injectable()
export class PrismaAccountEventRelayRepository implements IAccountEventRelayRepository {
  async pending(limit: number): Promise<string[]> {
    try {
      const rows = await prisma.$queryRaw<{ account_id: string }[]>`
        SELECT account_id FROM account_event WHERE seq IS NULL
        UNION
        SELECT account_id FROM account_event_batch WHERE due_at <= ${new Date()}
        LIMIT ${limit}`;
      return rows.map((row) => row.account_id);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listBatches(accountId: string): Promise<AccountEventBatch[]> {
    try {
      const rows = await prisma.account_event_batch.findMany({
        where: { account_id: accountId },
        orderBy: { due_at: "asc" },
      });
      return rows.map((row) => ({
        batchId: row.batch_id,
        fromSeq: row.from_seq,
        lastSeq: row.last_seq,
        dueAt: row.due_at,
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countBatch(
    accountId: string,
    { batchId, fromSeq, lastSeq }: AccountEventBatch,
    { since, types, channels }: BatchReading,
  ): Promise<BatchCount[]> {
    try {
      const rows = await prisma.account_event.groupBy({
        by: ["type", "pipeline_id"],
        where: {
          account_id: accountId,
          batch_id: batchId,
          seq: { gte: fromSeq, lte: lastSeq },
          occurred_at: { gte: since },
          type: { in: [...types] },
          OR: [
            { type: { not: "chat.assigned" } },
            ...channels.map((channel) => ({
              payload: { path: ["channel"], equals: channel },
            })),
          ],
        },
        _count: { _all: true },
      });
      return rows.map((row) => ({
        type: row.type as AccountEventType,
        pipelineId: row.pipeline_id,
        count: row._count._all,
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async activeModules(accountId: string): Promise<PlatformFeature[]> {
    try {
      const rows = await prisma.account_feature.findMany({
        where: { account_id: accountId },
        select: { key: true },
      });
      return normalizeSeatFeatures(rows.map(({ key }) => key));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async fanOut({
    accountId,
    fromSeq,
    eventIds,
    deliveries,
    open,
    closed,
  }: AccountFanOut): Promise<boolean> {
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO account_event_stream (account_id, last_seq)
          VALUES (${accountId}, 0) ON CONFLICT DO NOTHING`;
        const { count } = await tx.account_event_stream.updateMany({
          where: { account_id: accountId, last_seq: fromSeq },
          data: { last_seq: fromSeq + eventIds.length },
        });
        if (count === 0) return false;

        if (eventIds.length > 0) {
          await tx.$executeRaw`
            UPDATE account_event e SET seq = ${fromSeq}::int + n.place::int
            FROM unnest(${eventIds}::text[]) WITH ORDINALITY AS n(id, place)
            WHERE e.id = n.id AND e.account_id = ${accountId}`;
        }
        if (deliveries.length > 0) {
          await tx.webhook_delivery.createMany({
            data: deliveries.map(({ webhookId, event, eventType, seq }) => ({
              account_webhook_id: webhookId,
              event_id: event.eventId,
              event_seq: seq,
              event_type: eventType,
              payload: JSON.stringify(event),
            })),
            skipDuplicates: true,
          });
        }
        for (const batch of open) {
          const data = {
            from_seq: batch.fromSeq,
            last_seq: batch.lastSeq,
            due_at: batch.dueAt,
          };
          const key = { account_id: accountId, batch_id: batch.batchId };
          await tx.account_event_batch.upsert({
            where: { account_id_batch_id: key },
            create: { ...key, ...data },
            update: data,
          });
        }
        if (closed.length > 0) {
          await tx.account_event_batch.deleteMany({
            where: { account_id: accountId, batch_id: { in: closed } },
          });
        }
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
