import type {
  EmailCampaignPauseReason,
  EmailCampaignStatus,
  ContactEmailDTO,
  EmailRecipientEventType,
  EmailRecipientStatus,
} from "@pingo/shared-types";
import type {
  EmailCampaign,
  EmailCampaignCopy,
} from "../entity/email-campaign.entity";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { EmailRecipient } from "../entity/email-recipient.entity";

/** A contact saved as a recipient, with the e-mail it had then. */
export interface RecipientData {
  contactId: string;
  email: string;
}

export interface CreateEmailCampaignData {
  name: string;
  templateId: string;
  status: "DRAFT" | "SCHEDULED" | "SENDING";
  copy: EmailCampaignCopy | null;
  scheduledAt: Date | null;
  startedAt: Date | null;
  recipients: RecipientData[];
  /** Who created it: told when it starts at once. */
  origin?: ChangeOrigin;
}

/** What is absent stays. */
export interface EmailCampaignChanges {
  name?: string;
  templateId?: string;
  copy?: EmailCampaignCopy;
  /** The whole audience, replaced. */
  recipients?: RecipientData[];
}

/** A change of status, made only from one of `from`. */
export interface EmailCampaignTransition {
  from: EmailCampaignStatus[];
  to: EmailCampaignStatus;
  /** `null` drops it (back to a draft). */
  copy?: EmailCampaignCopy | null;
  scheduledAt?: Date | null;
  startedAt?: Date;
  completedAt?: Date;
  pausedReason?: EmailCampaignPauseReason | null;
  /** Who did it (default: Pingo): told when it starts, or pauses. */
  origin?: ChangeOrigin;
}

export interface RecipientPageQuery {
  status?: EmailRecipientStatus;
  /** Only the recipients this happened to. */
  event?: EmailRecipientEventType;
  /** A piece of the recipient's e-mail or of its live contact's name, case
   *  ignored. */
  search?: string;
  /** The id of the last recipient of the previous page. */
  after?: string;
  limit: number;
}

/** The account's campaigns and their recipients. */
export interface IEmailCampaignsRepository {
  /** The newest first, at most `limit`. */
  list(
    accountId: string,
    filter: { status?: EmailCampaignStatus },
    limit: number,
  ): Promise<EmailCampaign[]>;
  /** The campaigns whose send started in the period (`from` counts, `to`
   *  does not), the newest start first, at most `limit`. */
  listStartedBetween(
    accountId: string,
    period: { from: Date; to: Date },
    limit: number,
  ): Promise<EmailCampaign[]>;
  findById(accountId: string, id: string): Promise<EmailCampaign | null>;
  create(
    accountId: string,
    data: CreateEmailCampaignData,
  ): Promise<EmailCampaign>;
  /** Only a campaign in one of `statuses`; `null` otherwise. */
  update(
    accountId: string,
    id: string,
    statuses: EmailCampaignStatus[],
    changes: EmailCampaignChanges,
  ): Promise<EmailCampaign | null>;
  /** Compare-and-set: false when the campaign is not in `from`. */
  transition(
    accountId: string,
    id: string,
    transition: EmailCampaignTransition,
  ): Promise<boolean>;
  /**
   * Cancels for good, in one transaction: the campaign becomes CANCELED (no
   * schedule) and what it had not sent (QUEUED, or SENDING in flight) is
   * settled SKIPPED `canceled`. False when the campaign is not in `from`.
   */
  cancel(
    accountId: string,
    id: string,
    from: EmailCampaignStatus[],
  ): Promise<boolean>;
  /** Campaigns still open (DRAFT, SCHEDULED, SENDING or PAUSED). */
  countOpen(accountId: string): Promise<number>;
  listRecipients(
    accountId: string,
    campaignId: string,
    query: RecipientPageQuery,
  ): Promise<{ recipients: EmailRecipient[]; next: string | null }>;
  /** Every contact of the campaign, of the recipients still to be sent. */
  recipientContactIds(accountId: string, campaignId: string): Promise<string[]>;
  /** The e-mails a contact, or one merged into it, was sent, the newest
   *  first. */
  listByContact(
    accountId: string,
    contactId: string,
    limit: number,
  ): Promise<ContactEmailDTO[]>;
  /** The campaigns in `from` become PAUSED with `reason`. */
  pauseAll(
    accountId: string,
    from: EmailCampaignStatus[],
    reason: EmailCampaignPauseReason,
    origin?: ChangeOrigin,
  ): Promise<number>;
  /** E-mails the account's campaigns sent since `since`, the ones in flight
   *  included. */
  countSentSince(accountId: string, since: Date): Promise<number>;
}
