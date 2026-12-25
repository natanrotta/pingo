import { injectable } from "tsyringe";
import {
  type AccountEventType,
  normalizeSeatFeatures,
  type PlatformFeature,
} from "@pingo/shared-types";
import { gatherAgentWork } from "@core/database/gather-agent-work";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type {
  AccountEventBatch,
  AccountFanOut,
  BatchCount,
  BatchReading,
  ContactHolder,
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

  async holdersOf(
    accountId: string,
    contactIds: string[],
  ): Promise<ContactHolder[]> {
    if (contactIds.length === 0) return [];
    try {
      const rows = await prisma.$queryRaw<
        {
          contact_id: string;
          agent_id: string | null;
          is_free: boolean;
          pipeline_id: string | null;
          device_id: string | null;
        }[]
      >`
        SELECT contact_id, assignee_agent_id AS agent_id, pipeline_id,
          NULL AS device_id,
          num_nonnulls(assignee_agent_id, assignee_user_id) = 0 AS is_free
        FROM deal
        WHERE account_id = ${accountId} AND status = 'OPEN'
          AND contact_id = ANY(${contactIds}::text[])
        UNION ALL
        SELECT h.contact_id, h.assignee_agent_id, NULL, h.device_id,
          num_nonnulls(h.assignee_agent_id, h.assignee_user_id) = 0
        FROM chat h JOIN contact c ON c.id = h.contact_id
        WHERE h.account_id = ${accountId}
          AND h.contact_id = ANY(${contactIds}::text[])
          AND (h.deleted_at IS NULL OR h.deleted_at >= c.deleted_at)`;
      return rows.map((row) => ({
        contactId: row.contact_id,
        agentId: row.agent_id,
        isFree: row.is_free,
        pipelineId: row.pipeline_id,
        deviceId: row.device_id,
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async devicesOf(
    accountId: string,
    chatIds: string[],
  ): Promise<Map<string, string>> {
    if (chatIds.length === 0) return new Map();
    try {
      const rows = await prisma.chat.findMany({
        where: { account_id: accountId, id: { in: chatIds } },
        select: { id: true, device_id: true },
      });
      return new Map(rows.map((row) => [row.id, row.device_id]));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async askersOf(
    accountId: string,
    aiActionIds: string[],
  ): Promise<Map<string, string>> {
    if (aiActionIds.length === 0) return new Map();
    try {
      const rows = await prisma.ai_action.findMany({
        where: { account_id: accountId, id: { in: aiActionIds } },
        select: { id: true, agent_id: true },
      });
      return new Map(rows.map((row) => [row.id, row.agent_id]));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async fanOut({
    accountId,
    fromSeq,
    eventIds,
    deliveries,
    works,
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
        await gatherAgentWork(
          tx,
          accountId,
          works.map(({ subject, ...work }) => ({
            ...work,
            subjectType: subject.type,
            subjectId: subject.id,
          })),
        );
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
