import { randomUUID } from "node:crypto";
import { injectable } from "tsyringe";
import type { EmailCampaignPauseReason } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type {
  IEmailSendsRepository,
  SendCandidate,
  SendSettlement,
  SendingCampaign,
  StrandedAccount,
  UnsubscribeTarget,
} from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import { countSent } from "./prisma-email-campaigns.repository";

const STRANDED_REASON = {
  INVALID: "connection_invalid",
  PAUSED: "connection_paused",
} as const;

const LEFT = ["QUEUED", "SENDING"] as const;

@injectable()
export class PrismaEmailSendsRepository implements IEmailSendsRepository {
  async promoteDueInternal(now: Date, limit: number): Promise<number> {
    try {
      // Two processes promoting together each take different rows.
      return await prisma.$executeRaw`
        UPDATE email_campaign SET status = 'SENDING', started_at = ${now},
          updated_at = ${now}
        WHERE id IN (
          SELECT id FROM email_campaign
          WHERE status = 'SCHEDULED' AND scheduled_at <= ${now}
          ORDER BY scheduled_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)`;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async accountsReadyInternal(
    now: Date,
    dayStart: Date,
    limit: number,
  ): Promise<string[]> {
    try {
      // Pingo's count is bounded by the limit itself (it only has to tell
      // whether it is reached); MillionSend's is read in the round.
      const rows = await prisma.$queryRaw<{ account_id: string }[]>`
        SELECT a.account_id FROM millionsend_connector_auth a
        WHERE a.status = 'ACTIVE'
          AND (a.quota_resets_at IS NULL OR a.quota_resets_at <= ${now})
          AND (a.send_retry_at IS NULL OR a.send_retry_at <= ${now})
          AND (a.send_lease_until IS NULL OR a.send_lease_until <= ${now})
          AND EXISTS (
            SELECT 1 FROM email_campaign c
            WHERE c.account_id = a.account_id AND c.status = 'SENDING')
          AND (
            SELECT count(*) FROM (
              SELECT 1 FROM email_campaign_recipient r
              WHERE r.account_id = a.account_id
                AND (r.sent_at >= ${dayStart}
                  OR (r.status = 'SENDING' AND r.updated_at >= ${dayStart}))
              LIMIT a.daily_limit) AS spent
          ) < a.daily_limit
        ORDER BY a.last_served_at ASC NULLS FIRST, a.account_id
        LIMIT ${limit}`;
      return rows.map((row) => row.account_id);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async accountsStrandedInternal(limit: number): Promise<StrandedAccount[]> {
    try {
      const rows = await prisma.$queryRaw<
        { account_id: string; status: "INVALID" | "PAUSED" | null }[]
      >`
        SELECT DISTINCT c.account_id, a.status::text AS status
        FROM email_campaign c
        LEFT JOIN millionsend_connector_auth a ON a.account_id = c.account_id
        WHERE c.status = 'SENDING' AND (a.id IS NULL OR a.status <> 'ACTIVE')
        LIMIT ${limit}`;
      return rows.map((row) => ({
        accountId: row.account_id,
        reason: row.status ? STRANDED_REASON[row.status] : "disconnected",
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async withAccountLeaseInternal<T>(
    accountId: string,
    leaseMs: number,
    run: () => Promise<T>,
  ): Promise<{ acquired: true; value: T } | { acquired: false }> {
    const leaseId = randomUUID();
    const now = new Date();
    let taken: number;
    try {
      // One UPDATE: of two processes, the second re-reads the row the first
      // wrote and finds the lease live.
      ({ count: taken } = await prisma.millionsend_connector_auth.updateMany({
        where: {
          account_id: accountId,
          OR: [{ send_lease_until: null }, { send_lease_until: { lte: now } }],
        },
        data: {
          send_lease_id: leaseId,
          send_lease_until: new Date(now.getTime() + leaseMs),
          last_served_at: now,
        },
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
    if (taken === 0) return { acquired: false };
    try {
      return { acquired: true, value: await run() };
    } finally {
      await prisma.millionsend_connector_auth
        .updateMany({
          where: { account_id: accountId, send_lease_id: leaseId },
          data: { send_lease_id: null, send_lease_until: null },
        })
        // Not released: it runs out by itself.
        .catch(() => undefined);
    }
  }

  async sendingCampaignsInternal(
    accountId: string,
  ): Promise<SendingCampaign[]> {
    try {
      const rows = await prisma.email_campaign.findMany({
        where: { account_id: accountId, status: "SENDING" },
        orderBy: [{ started_at: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          subject: true,
          preheader: true,
          cta_url: true,
          html: true,
        },
      });
      return rows.flatMap((row) =>
        // The CHECK `email_campaign_copy_chk` keeps them set past DRAFT.
        row.subject !== null && row.cta_url !== null && row.html !== null
          ? [
              {
                id: row.id,
                name: row.name,
                copy: {
                  subject: row.subject,
                  preheader: row.preheader,
                  ctaUrl: row.cta_url,
                  html: row.html,
                },
              },
            ]
          : [],
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countSentSinceInternal(
    accountId: string,
    since: Date,
  ): Promise<number> {
    return countSent(accountId, since);
  }

  async claimableInternal(
    accountId: string,
    limit: number,
  ): Promise<SendCandidate[]> {
    try {
      // Each campaign offers at most `limit` rows (index (status,
      // campaign_id)); turn n of every campaign comes before turn n+1, the
      // campaign started first first. Left SENDING (a dead round) goes first.
      return await prisma.$queryRaw<SendCandidate[]>`
        WITH campaigns AS (
          SELECT id, started_at FROM email_campaign
          WHERE account_id = ${accountId} AND status = 'SENDING'
        ),
        offered AS (
          SELECT r.id, r.campaign_id, r.contact_id, r.status, c.started_at,
            row_number() OVER (PARTITION BY r.campaign_id ORDER BY r.id) AS turn
          FROM campaigns c
          CROSS JOIN LATERAL (
            SELECT id, campaign_id, contact_id, status
            FROM email_campaign_recipient
            WHERE campaign_id = c.id AND account_id = ${accountId}
              AND status IN ('SENDING', 'QUEUED')
            ORDER BY (status = 'SENDING') DESC, id
            LIMIT ${limit}
          ) r
        )
        SELECT id, campaign_id AS "campaignId", contact_id AS "contactId"
        FROM offered
        ORDER BY (status = 'SENDING') DESC, turn, started_at, campaign_id
        LIMIT ${limit}`;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async markSendingInternal(
    accountId: string,
    recipientId: string,
  ): Promise<boolean> {
    try {
      // Only while its campaign still sends: a pause mid-round stops here.
      const { count } = await prisma.email_campaign_recipient.updateMany({
        where: {
          id: recipientId,
          account_id: accountId,
          status: { in: [...LEFT] },
          campaign: { status: "SENDING" },
        },
        data: { status: "SENDING", attempts: { increment: 1 } },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async leaveInFlightInternal(
    accountId: string,
    recipientId: string,
  ): Promise<void> {
    try {
      await prisma.email_campaign_recipient.updateMany({
        where: { id: recipientId, account_id: accountId, status: "SENDING" },
        data: { attempts: { decrement: 1 } },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async settleInternal(
    accountId: string,
    recipientId: string,
    settlement: SendSettlement,
  ): Promise<void> {
    try {
      if (settlement.status === "SENT") {
        // A webhook may have moved the row on already (delivered, bounced):
        // then only what it lacks is filled, its status and error stay.
        await prisma.$executeRaw`
          UPDATE email_campaign_recipient SET
            status = CASE WHEN status IN ('QUEUED', 'SENDING')
              THEN 'SENT'::email_recipient_status ELSE status END,
            error = CASE WHEN status IN ('QUEUED', 'SENDING')
              THEN NULL ELSE error END,
            email = CASE WHEN status IN ('QUEUED', 'SENDING')
              THEN ${settlement.email} ELSE email END,
            provider_email_id = COALESCE(provider_email_id, ${settlement.providerEmailId}),
            sent_at = COALESCE(sent_at, ${settlement.at}),
            updated_at = now()
          WHERE id = ${recipientId} AND account_id = ${accountId}`;
        return;
      }
      await prisma.email_campaign_recipient.updateMany({
        where: {
          id: recipientId,
          account_id: accountId,
          status: { in: [...LEFT] },
        },
        data:
          settlement.status === "QUEUED"
            ? { status: "QUEUED", attempts: { decrement: 1 } }
            : { status: settlement.status, error: settlement.error },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pauseSendingInternal(
    accountId: string,
    reason: EmailCampaignPauseReason,
  ): Promise<number> {
    try {
      const { count } = await prisma.email_campaign.updateMany({
        where: { account_id: accountId, status: "SENDING" },
        data: { status: "PAUSED", paused_reason: reason },
      });
      return count;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async completeFinishedInternal(
    accountId: string,
    now: Date,
  ): Promise<number> {
    try {
      return await prisma.$executeRaw`
        UPDATE email_campaign c SET status = 'COMPLETED', completed_at = ${now},
          updated_at = ${now}
        WHERE c.account_id = ${accountId} AND c.status = 'SENDING'
          AND NOT EXISTS (
            SELECT 1 FROM email_campaign_recipient r
            WHERE r.campaign_id = c.id AND r.status IN ('QUEUED', 'SENDING'))`;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async unsubscribeTargetInternal(
    recipientId: string,
  ): Promise<UnsubscribeTarget | null> {
    try {
      const row = await prisma.email_campaign_recipient.findUnique({
        where: { id: recipientId },
        select: { account_id: true, contact_id: true, email: true },
      });
      if (!row) return null;
      const connection = await prisma.millionsend_connector_auth.findUnique({
        where: { account_id: row.account_id },
        select: { from_name: true },
      });
      return {
        accountId: row.account_id,
        contactId: row.contact_id,
        email: row.email,
        fromName: connection?.from_name ?? null,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async markUnsubscribedInternal(
    accountId: string,
    recipientId: string,
    at: Date,
  ): Promise<void> {
    try {
      await prisma.email_campaign_recipient.updateMany({
        where: {
          id: recipientId,
          account_id: accountId,
          unsubscribed_at: null,
        },
        data: { unsubscribed_at: at },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
