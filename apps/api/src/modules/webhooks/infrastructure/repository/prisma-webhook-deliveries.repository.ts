import type {
  EventOperations,
  EventOperationsFilter,
} from "@pingo/shared-types";
import { readEventOperations } from "./event-operations";
import { currentClaim } from "./delivery-claim";
import {
  activeDevice,
  canDeliverToAccount,
  canDeliverToAgent,
  canDeliverWebhook,
} from "@core/database/account-features";
import { ConflictError } from "@shared/error";
import { injectable } from "tsyringe";
import type { DeviceWebhooks } from "@pingo/shared-types";
import { deleteInBatches } from "@core/database/delete-in-batches";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import {
  Prisma,
  type webhook_delivery as PrismaDelivery,
} from "@generated/prisma/client";
import {
  type EventOf,
  WebhookDelivery,
} from "@modules/webhooks/domain/entity/webhook-delivery.entity";
import type {
  DeliveryClaim,
  FanOut,
  IWebhookDeliveriesRepository,
  PendingTarget,
} from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import type {
  AccountWebhookWork,
  AnyDeliveryWork,
  DeliveryWork,
  EventWork,
} from "@modules/webhooks/domain/value-object/delivery-work";
import { parseJson } from "@shared/util/parse-json";

/** A device's row has both (`webhook_delivery_destination_chk`). */
const toWork = (row: {
  device_id: string | null;
  hook: string | null;
}): DeliveryWork => ({
  deviceId: row.device_id!,
  hook: row.hook as keyof DeviceWebhooks,
});

// Allow at least the sweep interval plus a delivery lease before retention.
import { replayable } from "./delivery-claim";

/** The rows of a line, and whether its destination takes anything now. */
const lineOf = (work: AnyDeliveryWork): { is: Prisma.Sql; open: Prisma.Sql } =>
  "deviceId" in work
    ? {
        is: Prisma.sql`device_id = ${work.deviceId} AND hook = ${work.hook}`,
        open: canDeliverWebhook,
      }
    : "webhookId" in work
      ? {
          is: Prisma.sql`account_webhook_id = ${work.webhookId} AND EXISTS (SELECT 1 FROM account_webhook w WHERE w.id=webhook_delivery.account_webhook_id AND w.account_id=${work.accountId})`,
          open: canDeliverToAccount,
        }
      : {
          is: Prisma.sql`agent_id = ${work.agentId} AND hook = ${work.subject} AND EXISTS (SELECT 1 FROM agent a WHERE a.id=webhook_delivery.agent_id AND a.account_id=${work.accountId})`,
          open: canDeliverToAgent,
        };

@injectable()
export class PrismaWebhookDeliveriesRepository implements IWebhookDeliveriesRepository {
  async canPost(
    target: AnyDeliveryWork,
    claim: DeliveryClaim,
    timeoutMs: number,
  ): Promise<boolean> {
    if (!claim.claimId) return false;
    const line = lineOf(target);
    const [row] = await prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT EXISTS(SELECT FROM webhook_delivery
        WHERE id=${claim.id} AND status='PENDING' AND claim_id=${claim.claimId}
          AND cycle=${claim.cycle} AND attempts=${claim.attempts}
          AND next_attempt_at>${new Date(Date.now() + timeoutMs)}
          AND ${line.is} AND ${line.open}) AS ok`;
    return row?.ok === true;
  }
  async operations(
    accountId: string,
    filter: EventOperationsFilter,
  ): Promise<EventOperations> {
    try {
      return await readEventOperations(accountId, filter);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
  private toEntity<Work extends AnyDeliveryWork>(
    row: PrismaDelivery,
    work: Work,
  ): WebhookDelivery<Work> {
    const body = parseJson<Record<string, unknown>>(row.payload);
    const eventId = row.event_id ?? `evt_${row.device_id}_${row.event_seq}`;
    // Fence corrupt or swapped envelopes before signing. Legacy device rows
    // derive their identity from the stream, not a stored event_id.
    const valid =
      body &&
      body["eventId"] === eventId &&
      body["type"] === row.event_type &&
      typeof body["timestamp"] === "string" &&
      Number.isFinite(Date.parse(body["timestamp"])) &&
      body["data"] !== null &&
      typeof body["data"] === "object" &&
      !Array.isArray(body["data"]) &&
      (row.device_id === null || body["deviceId"] === row.device_id) &&
      (row.agent_id === null
        ? body["seq"] === row.event_seq
        : (body["data"] as Record<string, unknown>)["agentId"] ===
          row.agent_id);
    return new WebhookDelivery({
      id: row.id,
      claimId: row.claim_id,
      cycle: row.cycle,
      dispatchId: row.dispatch_id,
      terminalFailure: row.status === "DEAD" ? row.last_error : null,
      work,
      eventType: row.event_type,
      event: valid ? (body as EventOf<Work>) : null,
      attempts: row.attempts,
      nextAttemptAt: row.next_attempt_at,
      lastStatusCode: row.last_status_code,
      lastError: row.last_error,
      createdAt: row.created_at,
    });
  }

  async listDead(
    accountId: string,
    deviceId: string,
    limit: number,
  ): Promise<WebhookDelivery<DeliveryWork>[]> {
    try {
      const rows = await prisma.webhook_delivery.findMany({
        where: {
          device_id: deviceId,
          status: "DEAD",
          created_at: replayable(),
          device: { account_id: accountId },
        },
        orderBy: { created_at: "desc" },
        take: limit,
      });
      return rows.map((row) => this.toEntity(row, toWork(row)));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listDeadOfWebhook(
    work: AccountWebhookWork,
    limit: number,
  ): Promise<WebhookDelivery<AccountWebhookWork>[]> {
    try {
      const rows = await prisma.webhook_delivery.findMany({
        where: this.deadOf(work),
        orderBy: { event_seq: "desc" },
        take: limit,
      });
      return rows.map((row) => this.toEntity(row, work));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async resendOfWebhook(
    work: AccountWebhookWork,
    id?: string,
  ): Promise<number> {
    try {
      const { count } = await prisma.webhook_delivery.updateMany({
        where: { ...this.deadOf(work), ...(id !== undefined && { id }) },
        data: {
          status: "PENDING",
          cycle: { increment: 1 },
          attempts: 0,
          next_attempt_at: new Date(),
        },
      });
      return count;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  private deadOf({
    accountId,
    webhookId,
  }: AccountWebhookWork): Prisma.webhook_deliveryWhereInput {
    return {
      account_webhook_id: webhookId,
      status: "DEAD",
      created_at: replayable(),
      account_webhook: { account_id: accountId },
    };
  }

  async resend(
    accountId: string,
    deviceId: string,
    id: string,
  ): Promise<DeliveryWork | null> {
    try {
      const [row] = await prisma.webhook_delivery.updateManyAndReturn({
        where: {
          id,
          device_id: deviceId,
          status: "DEAD",
          created_at: replayable(),
          device: { account_id: accountId },
        },
        data: {
          status: "PENDING",
          cycle: { increment: 1 },
          attempts: 0,
          next_attempt_at: new Date(),
        },
        select: { device_id: true, hook: true },
      });
      return row ? toWork(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findStream(
    deviceId: string,
  ): Promise<{ relayedSeq: number; lastSeq: number } | null> {
    try {
      const row = await prisma.device_event_stream.findUnique({
        where: { device_id: deviceId },
      });
      return row && { relayedSeq: row.relayed_seq, lastSeq: row.last_seq };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pendingStreams(limit: number, after?: string): Promise<string[]> {
    try {
      const rows = await prisma.$queryRaw<{ device_id: string }[]>`
        SELECT device_id FROM device_event_stream
        WHERE relayed_seq < last_seq
        AND device_id > ${after ?? ""} ORDER BY device_id
        LIMIT ${limit}`;
      return rows.map((row) => row.device_id);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async fanOut(batch: FanOut): Promise<boolean> {
    try {
      return await prisma.$transaction(async (tx) => {
        const { count } = await tx.device_event_stream.updateMany({
          where: { device_id: batch.deviceId, relayed_seq: batch.fromSeq },
          data: { relayed_seq: batch.toSeq, relayed_at: new Date() },
        });
        if (count === 0) return false;

        if (batch.publications.length) {
          const published = await tx.$executeRaw`
            UPDATE device_event e SET published_at=${new Date()},disposition=n.disposition
            FROM unnest(${batch.publications.map((p) => p.seq)}::int[],${batch.publications.map((p) => p.disposition)}::text[]) n(seq,disposition)
            WHERE e.device_id=${batch.deviceId} AND e.seq=n.seq`;
          if (published !== batch.publications.length)
            throw new ConflictError(
              "Device event selection changed before publication",
            );
        }
        if (batch.deliveries.length > 0) {
          await tx.webhook_delivery.createMany({
            data: batch.deliveries.map(({ hook, event, notBefore }) => ({
              device_id: batch.deviceId,
              event_seq: event.seq,
              event_type: event.type,
              hook,
              payload: JSON.stringify(event),
              next_attempt_at: notBefore,
            })),
          });
        }
        if (batch.cancelDisconnectsBefore !== null) {
          await tx.webhook_delivery.deleteMany({
            where: {
              device_id: batch.deviceId,
              event_type: "device.disconnected",
              event_seq: { lt: batch.cancelDisconnectsBefore },
              status: "PENDING",
              // Not attempted yet. Once it was, the receiver may know about it.
              attempts: 0,
              next_attempt_at: { gt: new Date() },
            },
          });
        }
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async claimNext<Work extends AnyDeliveryWork>(
    target: Work,
    leaseUntil: Date,
    maxAttempts = 3,
  ): Promise<WebhookDelivery<Work> | null> {
    try {
      const line = lineOf(target);
      // Only the oldest one, even while it waits for its next attempt: that is
      // what keeps the order. Who comes second waits for the row, and then finds
      // it leased. Times are parameters, never now(): the columns hold UTC, and
      // now() would be converted to the time zone of the database session.
      const now = new Date();
      // Settle an abandoned last lease in the same conditional UPDATE.
      // Filtering it from the subquery would strand the head or break FIFO.
      const limit = Math.min(3, maxAttempts);
      const cutoff = new Date(
        Math.max(leaseUntil.getTime(), now.getTime()) - 7 * 86400000,
      );
      const closed = Prisma.sql`attempts >= ${limit} OR created_at < ${cutoff}`;
      const [claimed] = await prisma.$queryRaw<PrismaDelivery[]>`
        UPDATE webhook_delivery SET
          status = CASE WHEN ${closed} THEN 'DEAD' ELSE status END,
          last_error = CASE
            WHEN ${closed} AND claim_id IS NOT NULL THEN 'outcome_unknown'
            WHEN created_at < ${cutoff} THEN 'expired'
            WHEN attempts >= ${limit} THEN 'attempts_exhausted'
            ELSE last_error END,
          last_status_code=CASE WHEN ${closed} AND claim_id IS NOT NULL THEN NULL ELSE last_status_code END,
          attempts = CASE WHEN ${closed} THEN attempts ELSE attempts + 1 END,
          next_attempt_at = CASE WHEN ${closed} THEN next_attempt_at ELSE ${leaseUntil} END,
          updated_at = ${now}
        WHERE id = (
            SELECT id FROM webhook_delivery
            WHERE ${line.is} AND status = 'PENDING'
            ORDER BY event_seq
            LIMIT 1)
          AND status = 'PENDING'
          AND ${line.open} AND next_attempt_at <= ${now}
        RETURNING *`;
      return claimed ? this.toEntity(claimed, target) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async nextAttemptAt(target: AnyDeliveryWork): Promise<Date | null> {
    try {
      if (!("deviceId" in target)) {
        const line = lineOf(target);
        const [next] = await prisma.$queryRaw<{ next_attempt_at: Date }[]>`
          SELECT next_attempt_at FROM webhook_delivery
          WHERE ${line.is} AND status = 'PENDING' AND ${line.open}
          ORDER BY event_seq
          LIMIT 1`;
        return next?.next_attempt_at ?? null;
      }
      const { deviceId, hook } = target;
      const row = await prisma.webhook_delivery.findFirst({
        where: {
          device_id: deviceId,
          hook,
          status: "PENDING",
          device: activeDevice("DEVICE_WEBHOOKS"),
        },
        orderBy: { event_seq: "asc" },
        select: { next_attempt_at: true },
      });
      return row?.next_attempt_at ?? null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pendingTargets(
    limit: number,
    deviceId?: string,
    after?: PendingTarget,
    until?: Date,
  ): Promise<PendingTarget[]> {
    try {
      const rows = await prisma.$queryRaw<
        { device_id: string; hook: string; next_attempt_at: Date }[]
      >`
        SELECT * FROM (
          SELECT DISTINCT ON (device_id, hook) device_id, hook, next_attempt_at
          FROM webhook_delivery
          WHERE status = 'PENDING' AND ${canDeliverWebhook}
            AND (${deviceId ?? null}::text IS NULL OR device_id = ${deviceId ?? null})
          ORDER BY device_id, hook, event_seq) AS heads
        WHERE ${after ? Prisma.sql`(next_attempt_at,device_id,hook) > (${after.dueAt},${after.target.deviceId},${after.target.hook})` : Prisma.sql`true`}
          ${until ? Prisma.sql`AND next_attempt_at <= ${until}` : Prisma.empty}
        ORDER BY next_attempt_at,device_id, hook
        LIMIT ${limit}`;
      return rows.map((row) => ({
        target: toWork(row),
        dueAt: row.next_attempt_at,
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pendingLines(
    limit: number,
    accountId?: string,
    after?: PendingTarget<EventWork>,
    until?: Date,
  ): Promise<PendingTarget<EventWork>[]> {
    try {
      const rows = await prisma.$queryRaw<
        {
          account_id: string;
          webhook_id: string | null;
          agent_id: string | null;
          subject: string | null;
          next_attempt_at: Date;
        }[]
      >`
        SELECT * FROM (SELECT * FROM (
          SELECT DISTINCT ON (w.id) w.account_id, w.id AS webhook_id,
            NULL AS agent_id, NULL AS subject, next_attempt_at
          FROM webhook_delivery
          JOIN account_webhook w ON w.id = webhook_delivery.account_webhook_id
          WHERE status = 'PENDING' AND ${canDeliverToAccount}
            AND (${accountId ?? null}::text IS NULL OR w.account_id = ${accountId ?? null})
          ORDER BY w.id, event_seq) AS webhooks
        UNION ALL
        SELECT * FROM (
          SELECT DISTINCT ON (g.id, hook) g.account_id, NULL, g.id, hook, next_attempt_at
          FROM webhook_delivery
          JOIN agent g ON g.id = webhook_delivery.agent_id
          WHERE status = 'PENDING' AND ${canDeliverToAgent}
            AND (${accountId ?? null}::text IS NULL OR g.account_id = ${accountId ?? null})
          ORDER BY g.id, hook, event_seq) AS agents) heads
        WHERE ${
          after
            ? Prisma.sql`(next_attempt_at,account_id,coalesce(webhook_id,''),coalesce(agent_id,''),coalesce(subject,'')) >
          (${after.dueAt},${after.target.accountId},${"webhookId" in after.target ? after.target.webhookId : ""},${"agentId" in after.target ? after.target.agentId : ""},${"subject" in after.target ? after.target.subject : ""})`
            : Prisma.sql`true`
        }
          ${until ? Prisma.sql`AND next_attempt_at <= ${until}` : Prisma.empty}
        ORDER BY next_attempt_at,account_id,coalesce(webhook_id,''),coalesce(agent_id,''),coalesce(subject,'')
        LIMIT ${limit}`;
      return rows.map((row) => ({
        target: row.webhook_id
          ? { accountId: row.account_id, webhookId: row.webhook_id }
          : {
              accountId: row.account_id,
              agentId: row.agent_id!,
              subject: row.subject!,
            },
        dueAt: row.next_attempt_at,
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async markDelivered(
    claim: DeliveryClaim,
    statusCode: number,
  ): Promise<boolean> {
    try {
      const { count } = await prisma.webhook_delivery.updateMany({
        where: currentClaim(claim),
        data: {
          status: "DELIVERED",
          last_status_code: statusCode,
          last_error: null,
        },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async markFailed(
    claim: DeliveryClaim,
    failure: { statusCode: number | null; error: string; retryAt: Date | null },
  ): Promise<boolean> {
    try {
      const { count } = await prisma.webhook_delivery.updateMany({
        where: currentClaim(claim),
        data: {
          last_status_code: failure.statusCode,
          last_error: failure.error,
          ...(failure.retryAt
            ? { next_attempt_at: failure.retryAt }
            : { status: "DEAD" }),
        },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async purge(before: Date): Promise<number> {
    try {
      // Attempts contain operational metadata only, with a separate 30-day lifetime.
      const cutoff = new Date(Date.now() - 30 * 86_400_000);
      await deleteInBatches((limit) =>
        prisma.delivery_attempt.deleteMany({
          where: {
            OR: [
              { finished_at: { lt: cutoff } },
              { finished_at: null, started_at: { lt: cutoff } },
            ],
          },
          limit,
        }),
      );
      return await deleteInBatches(async (limit) => ({
        count: await prisma.$executeRaw`
          DELETE FROM webhook_delivery WHERE id IN (
            SELECT id FROM webhook_delivery WHERE created_at < ${before}
            AND (claim_id IS NULL OR next_attempt_at <= ${new Date()})
            ORDER BY created_at,id LIMIT ${limit} FOR UPDATE SKIP LOCKED
          )`,
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
