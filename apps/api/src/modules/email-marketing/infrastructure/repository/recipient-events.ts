import type {
  EmailEventType,
  EmailRecipientEventType,
} from "@pingo/shared-types";
import { appendAccountEvents } from "@core/database/append-account-event";
import { Prisma } from "@generated/prisma/client";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";

type Tx = Prisma.TransactionClient;

export interface NewRecipientEvent {
  type: EmailRecipientEventType;
  at: Date;
  link?: string | null;
  reason?: string | null;
  /** An open only a click tells of. */
  implied?: boolean;
  /** The click it is, or comes from: one taken back already is not written. */
  clickAt?: Date;
}

/** What the account's log is told at once. A click waits
 *  (`tellClickInternal`), and an implied open is only told as its click. */
const TOLD_AS: Partial<Record<EmailRecipientEventType, EmailEventType>> = {
  DELIVERED: "email.delivered",
  OPENED: "email.opened",
  BOUNCED: "email.bounced",
  COMPLAINED: "email.complained",
  UNSUBSCRIBED: "email.unsubscribed",
};

/** Writes what happened to a recipient, and tells the account's log, in the
 *  transaction of the change. What was written already is written once. */
export async function recordRecipientEvent(
  tx: Tx,
  accountId: string,
  recipientId: string,
  event: NewRecipientEvent,
): Promise<void> {
  const { type, at, link = null, reason = null, implied = false } = event;
  const toldAs = implied ? undefined : TOLD_AS[type];
  const notTakenBack = event.clickAt
    ? Prisma.sql`AND r.click_retracted_at IS DISTINCT FROM ${event.clickAt}::timestamp`
    : Prisma.empty;
  // A click is the only one left to tell.
  const toldAt = type === "CLICKED" ? null : new Date();
  const written = await tx.$executeRaw`
    INSERT INTO email_recipient_event (account_id, campaign_id, recipient_id,
      contact_id, type, link, reason, implied, occurred_at, told_at)
    SELECT r.account_id, r.campaign_id, r.id, r.contact_id, ${type}, ${link},
      ${reason}, ${implied}, ${at}::timestamp, ${toldAt}::timestamp
    FROM email_campaign_recipient r
    WHERE r.id = ${recipientId} AND r.account_id = ${accountId} ${notTakenBack}
    ON CONFLICT DO NOTHING`;
  if (written === 0 || !toldAs) return;
  await tellRecipientEvent(tx, accountId, recipientId, toldAs, at, {
    link,
    reason,
  });
}

/** An e-mail is about the contact its own became, when it was merged; null
 *  once that one was deleted. */
async function liveContactOf(
  tx: Tx,
  accountId: string,
  contactId: string,
): Promise<string | null> {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE person AS (
      SELECT id, merged_into_id, deleted_at FROM contact
      WHERE id = ${contactId} AND account_id = ${accountId}
      UNION
      SELECT c.id, c.merged_into_id, c.deleted_at FROM contact c
      JOIN person ON c.id = person.merged_into_id
      WHERE c.account_id = ${accountId})
    SELECT id FROM person WHERE merged_into_id IS NULL AND deleted_at IS NULL`;
  return row?.id ?? null;
}

export async function tellRecipientEvent(
  tx: Tx,
  accountId: string,
  recipientId: string,
  type: EmailEventType,
  at: Date,
  { link, reason }: { link: string | null; reason: string | null },
): Promise<void> {
  const recipient = await tx.email_campaign_recipient.findFirstOrThrow({
    where: { id: recipientId, account_id: accountId },
    select: {
      contact_id: true,
      campaign_id: true,
      campaign: { select: { name: true } },
    },
  });
  // Deleting a contact is final: nobody is told of it any more.
  const contactId = await liveContactOf(tx, accountId, recipient.contact_id);
  if (!contactId) return;
  const email = { recipientId, campaignName: recipient.campaign.name };
  const payload =
    type === "email.clicked"
      ? { ...email, link }
      : type === "email.bounced"
        ? { ...email, reason }
        : email;
  await appendAccountEvents(tx, {
    accountId,
    type,
    payload,
    campaignId: recipient.campaign_id,
    contactId,
    origin: SYSTEM_ORIGIN,
    occurredAt: at,
    // The type and its payload go together above.
  } as NewAccountEvent);
}
