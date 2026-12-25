import { hasModules } from "@core/database/account-features";
import { randomUUID } from "node:crypto";
import { injectable } from "tsyringe";
import type { EmailCampaignPauseReason } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type {
  IEmailSendsRepository,
  SendCandidate,
  SendSettlement,
  PendingSends,
  SendingCampaign,
  UnsubscribeTarget,
} from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import { tellCampaigns } from "./campaign-events";
import { recordRecipientEvent } from "./recipient-events";
import { countSent } from "./prisma-email-campaigns.repository";

const LEFT = ["QUEUED", "SENDING"] as const;

@injectable()
export class PrismaEmailSendsRepository implements IEmailSendsRepository {
  async startDueInternal(
    campaignId: string,
    now: Date,
  ): Promise<string | null> {
    try {
      return await prisma.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<
          { id: string; name: string; account_id: string }[]
        >`
        UPDATE email_campaign SET status = 'SENDING', started_at = ${now},
          updated_at = ${now}
        WHERE id = ${campaignId} AND status = 'SCHEDULED' AND EXISTS(SELECT 1 FROM account_feature f WHERE f.account_id=email_campaign.account_id AND f.key='EMAIL_MARKETING')
          AND scheduled_at <= ${now}
        RETURNING id, name, account_id`;
        if (!row) return null;
        await tellCampaigns(tx, row.account_id, [row], {
          to: "started",
          resumed: false,
        });
        return row.account_id;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pausedUntilInternal(
    accountId: string,
    now: Date,
  ): Promise<Date | null> {
    try {
      const row = await prisma.millionsend_connector_auth.findFirst({
        where: { account_id: accountId },
        select: { quota_resets_at: true, send_retry_at: true },
      });
      const until = [row?.quota_resets_at, row?.send_retry_at]
        .filter((at): at is Date => at != null && at > now)
        .sort((a, b) => b.getTime() - a.getTime());
      return until[0] ?? null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pendingInternal(): Promise<PendingSends> {
    try {
      const [sending, scheduled] = await Promise.all([
        prisma.email_campaign.findMany({
          where: { status: "SENDING", account: hasModules("EMAIL_MARKETING") },
          select: { account_id: true },
          distinct: ["account_id"],
        }),
        prisma.email_campaign.findMany({
          where: {
            status: "SCHEDULED",
            account: hasModules("EMAIL_MARKETING"),
            scheduled_at: { not: null },
          },
          select: { id: true, scheduled_at: true },
        }),
      ]);
      return {
        accountIds: sending.map((row) => row.account_id),
        scheduled: scheduled.map((row) => ({
          campaignId: row.id,
          scheduledAt: row.scheduled_at as Date,
        })),
      };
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
        where: {
          account_id: accountId,
          status: "SENDING",
          account: hasModules("EMAIL_MARKETING"),
        },
        orderBy: [{ started_at: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          subject: true,
          html: true,
        },
      });
      return rows.flatMap((row) =>
        // The CHECK `email_campaign_copy_chk` keeps them set past DRAFT.
        row.subject !== null && row.html !== null
          ? [
              {
                id: row.id,
                name: row.name,
                copy: {
                  subject: row.subject,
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
          WHERE account_id = ${accountId} AND status = 'SENDING' AND EXISTS(SELECT 1 FROM account_feature WHERE account_id=${accountId} AND key='EMAIL_MARKETING')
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
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`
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
          await recordRecipientEvent(tx, accountId, recipientId, {
            type: "SENT",
            at: settlement.at,
          });
        });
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
      return await prisma.$transaction(async (tx) => {
        const paused = await tx.email_campaign.updateManyAndReturn({
          where: {
            account_id: accountId,
            status: "SENDING",
            account: hasModules("EMAIL_MARKETING"),
          },
          data: { status: "PAUSED", paused_reason: reason },
          select: { id: true, name: true },
        });
        await tellCampaigns(tx, accountId, paused, { to: "paused", reason });
        return paused.length;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async completeFinishedInternal(
    accountId: string,
    now: Date,
  ): Promise<number> {
    try {
      return await prisma.$transaction(async (tx) => {
        const done = await tx.$queryRaw<{ id: string; name: string }[]>`
        UPDATE email_campaign c SET status = 'COMPLETED', completed_at = ${now},
          updated_at = ${now}
        WHERE c.account_id = ${accountId} AND c.status = 'SENDING'
          AND NOT EXISTS (
            SELECT 1 FROM email_campaign_recipient r
            WHERE r.campaign_id = c.id AND r.status IN ('QUEUED', 'SENDING'))
        RETURNING c.id, c.name`;
        await tellCampaigns(tx, accountId, done, { to: "completed" });
        return done.length;
      });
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
      await prisma.$transaction(async (tx) => {
        const { count } = await tx.email_campaign_recipient.updateMany({
          where: {
            id: recipientId,
            account_id: accountId,
            unsubscribed_at: null,
          },
          data: { unsubscribed_at: at },
        });
        if (count === 0) return;
        await recordRecipientEvent(tx, accountId, recipientId, {
          type: "UNSUBSCRIBED",
          at,
        });
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
