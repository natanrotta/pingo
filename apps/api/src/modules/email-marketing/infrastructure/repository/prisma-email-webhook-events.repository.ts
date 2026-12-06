import { injectable } from "tsyringe";
import type { EmailCampaignPauseReason } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { retryDeadlock } from "@core/database/transaction";
import { Prisma } from "@generated/prisma/client";
import type {
  EmailWebhookDelivery,
  EmailWebhookOutcome,
  IEmailWebhookEventsRepository,
} from "@modules/email-marketing/domain/repository/email-webhook-events-repository.interface";
import {
  RECIPIENT_STATUS_RANK,
  type AccountChange,
  type RecipientChange,
} from "@modules/email-marketing/domain/value-object/email-webhook-change";
import { insertSuppression } from "./prisma-email-suppressions.repository";

type Tx = Prisma.TransactionClient;

/** The rank of the row's status, as SQL (`RECIPIENT_STATUS_RANK`; any other
 *  status is 0). Built from constants only. */
const STATUS_RANK = Prisma.raw(
  `(CASE status ${Object.entries(RECIPIENT_STATUS_RANK)
    .map(([status, rank]) => `WHEN '${status}' THEN ${rank}`)
    .join(" ")} ELSE 0 END)`,
);

/** The connection's pause when MillionSend stops the team's sends. */
const DELIVERABILITY_PAUSED = "deliverability_paused";
const CAMPAIGN_PAUSE: EmailCampaignPauseReason = "connection_paused";

/** How often `last_event_at` is written. */
const LAST_EVENT_EVERY_MS = 30_000;

/** MillionSend stamps the open a click implies 1 ms before it. */
const openBefore = (click: Date): Date => new Date(click.getTime() - 1);
/** The click an open by click came from. */
const clickOf = (open: Date): Date => new Date(open.getTime() + 1);

@injectable()
export class PrismaEmailWebhookEventsRepository implements IEmailWebhookEventsRepository {
  async applyInternal(
    delivery: EmailWebhookDelivery,
  ): Promise<EmailWebhookOutcome> {
    const { accountId, change } = delivery;
    try {
      // "Último evento" is for a person: one write every 30 s at most, not
      // one per event of a burst.
      await prisma.millionsend_connector_auth.updateMany({
        where: {
          account_id: accountId,
          OR: [
            { last_event_at: null },
            {
              last_event_at: {
                lt: new Date(
                  delivery.receivedAt.getTime() - LAST_EVENT_EVERY_MS,
                ),
              },
            },
          ],
        },
        data: { last_event_at: delivery.receivedAt },
      });
      const recipient =
        change.target === "recipient"
          ? await prisma.email_campaign_recipient.findUnique({
              where: {
                account_id_provider_email_id: {
                  account_id: accountId,
                  provider_email_id: change.emailId,
                },
              },
              select: { id: true, email: true },
            })
          : null;
      if (
        change.target === "recipient" &&
        !recipient &&
        !delivery.recordUnknown
      ) {
        return "unknown_email";
      }

      return await retryDeadlock(() =>
        prisma.$transaction(async (tx) => {
          const recorded = await tx.$executeRaw`
            INSERT INTO email_webhook_event (account_id, webhook_id, type, received_at)
            VALUES (${accountId}, ${delivery.webhookId}, ${delivery.type}, ${delivery.receivedAt})
            ON CONFLICT (account_id, webhook_id) DO NOTHING`;
          if (recorded === 0) return "duplicate";
          if (change.target === "recipient" && !recipient) return "ignored";
          if (change.target === "recipient" && recipient) {
            await applyToRecipient(
              tx,
              accountId,
              recipient,
              change.change,
              delivery.receivedAt,
            );
          } else if (change.target === "account") {
            await applyToAccount(tx, accountId, change.change);
          }
          return "applied";
        }),
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async purge(before: Date): Promise<number> {
    try {
      const { count } = await prisma.email_webhook_event.deleteMany({
        where: { received_at: { lt: before } },
      });
      return count;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}

/** One guarded UPDATE per event: a date is set only while it is null, a
 *  status only goes up the rank. */
async function applyToRecipient(
  tx: Tx,
  accountId: string,
  recipient: { id: string; email: string },
  change: RecipientChange,
  now: Date,
): Promise<void> {
  const where = Prisma.sql`WHERE id = ${recipient.id} AND account_id = ${accountId}`;
  switch (change.kind) {
    case "sent":
      await tx.$executeRaw`
        UPDATE email_campaign_recipient
        SET sent_at = COALESCE(sent_at, ${change.at}), updated_at = ${now}
        ${where} AND sent_at IS NULL`;
      return;
    case "delivered":
      await tx.$executeRaw`
        UPDATE email_campaign_recipient
        SET delivered_at = COALESCE(delivered_at, ${change.at}),
          status = CASE WHEN status IN ('SENDING', 'SENT')
            THEN 'DELIVERED'::email_recipient_status ELSE status END,
          updated_at = ${now}
        ${where}`;
      return;
    case "opened": {
      // An open a retracted click implied never counts; the earliest open
      // wins, whatever the order of arrival.
      const fromRetracted = change.byClick
        ? Prisma.sql`AND click_retracted_at IS DISTINCT FROM ${clickOf(change.at)}`
        : Prisma.empty;
      await tx.$executeRaw`
        UPDATE email_campaign_recipient
        SET opened_by_click = CASE WHEN opened_at IS NULL OR ${change.at} < opened_at
            THEN ${change.byClick} ELSE opened_by_click END,
          opened_at = LEAST(opened_at, ${change.at}),
          updated_at = ${now}
        ${where} ${fromRetracted}`;
      return;
    }
    case "clicked": {
      const open = openBefore(change.at);
      // A click a machine made (retracted before it arrived) never counts.
      await tx.$executeRaw`
        UPDATE email_campaign_recipient
        SET clicked_at = LEAST(clicked_at, ${change.at}),
          opened_by_click = CASE WHEN opened_at IS NULL OR ${open} < opened_at
            THEN true ELSE opened_by_click END,
          opened_at = LEAST(opened_at, ${open}),
          updated_at = ${now}
        ${where} AND click_retracted_at IS DISTINCT FROM ${change.at}`;
      return;
    }
    case "click_retracted": {
      const open = openBefore(change.clickAt);
      // The tombstone first: the click may not have arrived yet.
      await tx.$executeRaw`
        UPDATE email_campaign_recipient
        SET click_retracted_at = ${change.clickAt},
          clicked_at = CASE WHEN clicked_at = ${change.clickAt}
            THEN NULL ELSE clicked_at END,
          opened_at = CASE WHEN clicked_at = ${change.clickAt}
              AND opened_by_click AND opened_at = ${open}
            THEN NULL ELSE opened_at END,
          opened_by_click = CASE WHEN clicked_at = ${change.clickAt}
              AND opened_by_click AND opened_at = ${open}
            THEN false ELSE opened_by_click END,
          updated_at = ${now}
        ${where}`;
      return;
    }
    case "problem": {
      const rank = RECIPIENT_STATUS_RANK[change.status];
      const stamp =
        change.status === "BOUNCED"
          ? Prisma.sql`, bounced_at = COALESCE(bounced_at, ${change.at})`
          : change.status === "COMPLAINED"
            ? Prisma.sql`, complained_at = COALESCE(complained_at, ${change.at})`
            : Prisma.empty;
      await tx.$executeRaw`
        UPDATE email_campaign_recipient
        SET status = CASE WHEN ${STATUS_RANK} < ${rank}
            THEN ${change.status}::email_recipient_status ELSE status END,
          error = CASE WHEN ${STATUS_RANK} < ${rank}
            THEN COALESCE(${change.error}::text, error) ELSE error END,
          updated_at = ${now}
          ${stamp}
        ${where}`;
      if (change.suppress) {
        await insertSuppression(
          tx,
          accountId,
          recipient.email,
          change.suppress,
          recipient.id,
        );
      }
      return;
    }
  }
}

async function applyToAccount(
  tx: Tx,
  accountId: string,
  change: AccountChange,
): Promise<void> {
  if (change.kind === "quota") {
    // The send loop waits for it; a later date never moves back.
    await tx.millionsend_connector_auth.updateMany({
      where: {
        account_id: accountId,
        OR: [
          { quota_resets_at: null },
          { quota_resets_at: { lt: change.resetsAt } },
        ],
      },
      data: { quota_resets_at: change.resetsAt },
    });
    return;
  }
  const alert = JSON.stringify(change.alert);
  if (change.alert.kind === "warning") {
    // Never over a newer alert, nor over a pause still in force (the
    // connection was not resumed after it).
    await tx.$executeRaw`
      UPDATE millionsend_connector_auth
      SET deliverability_alert = ${alert}::jsonb,
        deliverability_alert_at = ${change.at}, updated_at = now()
      WHERE account_id = ${accountId}
        AND (deliverability_alert_at IS NULL OR deliverability_alert_at <= ${change.at})
        AND NOT COALESCE(deliverability_alert->>'kind' = 'paused'
          AND (resumed_at IS NULL OR resumed_at < deliverability_alert_at), false)`;
    return;
  }
  // A pause older than the last resume ("Testar conexão" after fixing it at
  // MillionSend), or than the alert stored, is history: it pauses nothing.
  // As a 403 of MillionSend does in the send loop: the connection pauses,
  // and so do the campaigns being sent.
  const paused = await tx.$executeRaw`
    UPDATE millionsend_connector_auth
    SET deliverability_alert = ${alert}::jsonb,
      deliverability_alert_at = ${change.at},
      status = CASE WHEN status = 'ACTIVE'
        THEN 'PAUSED'::email_connection_status ELSE status END,
      paused_reason = CASE WHEN status = 'ACTIVE'
        THEN ${DELIVERABILITY_PAUSED} ELSE paused_reason END,
      updated_at = now()
    WHERE account_id = ${accountId}
      AND (deliverability_alert_at IS NULL OR deliverability_alert_at <= ${change.at})
      AND (resumed_at IS NULL OR resumed_at < ${change.at})`;
  if (paused === 0) return;
  await tx.email_campaign.updateMany({
    where: { account_id: accountId, status: "SENDING" },
    data: { status: "PAUSED", paused_reason: CAMPAIGN_PAUSE },
  });
}
