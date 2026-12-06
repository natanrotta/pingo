import type {
  EmailAbLabel,
  EmailCampaignPauseReason,
  EmailCampaignStatus,
  EmailRecipientEngagement,
  EmailRecipientStatus,
} from "@pingo/shared-types";
import type {
  EmailCampaign,
  EmailCampaignCopy,
} from "../entity/email-campaign.entity";
import type { EmailRecipient } from "../entity/email-recipient.entity";

/** A contact saved as a recipient, with the e-mail it had then. */
export interface RecipientData {
  contactId: string;
  email: string;
}

export interface CreateEmailCampaignData {
  name: string;
  templateId: string;
  /** A variation of this test (`label` is picked by the repository: the
   *  first free letter). */
  abTest: { id: string; name: string } | null;
  status: "DRAFT" | "SCHEDULED" | "SENDING";
  copy: EmailCampaignCopy | null;
  scheduledAt: Date | null;
  startedAt: Date | null;
  recipients: RecipientData[];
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
}

export interface RecipientPageQuery {
  status?: EmailRecipientStatus;
  /** Only the recipients with this date set. */
  engaged?: EmailRecipientEngagement;
  /** The id of the last recipient of the previous page. */
  after?: string;
  limit: number;
}

export interface AbTaken {
  contactId: string;
  label: EmailAbLabel;
}

/**
 * The account's campaigns and their recipients. A contact is in one
 * variation of a test only: a write that would put it in two throws
 * `EMAIL_AB_CONTACT_CONFLICT` (409, how many), whoever wrote first.
 */
export interface IEmailCampaignsRepository {
  /** The newest first, at most `limit`. */
  list(
    accountId: string,
    filter: { status?: EmailCampaignStatus },
    limit: number,
  ): Promise<EmailCampaign[]>;
  findById(accountId: string, id: string): Promise<EmailCampaign | null>;
  /** The test's variations, by letter. */
  findVariations(accountId: string, abTestId: string): Promise<EmailCampaign[]>;
  /** Throws `EMAIL_AB_TEST_FULL` when the test has its 4 letters. */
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
   * schedule) and what it had not sent is settled SKIPPED `canceled`. The
   * QUEUED ones, never sent, leave the test (`ab_group_id` null), so another
   * variation may take those contacts; one in flight stays held. False when
   * the campaign is not in `from`.
   */
  cancel(
    accountId: string,
    id: string,
    from: EmailCampaignStatus[],
  ): Promise<boolean>;
  /** Campaigns still open (DRAFT, SCHEDULED, SENDING or PAUSED). */
  countOpen(accountId: string): Promise<number>;
  /** The test's SCHEDULED variations move to `scheduledAt` together. */
  rescheduleTest(
    accountId: string,
    abTestId: string,
    scheduledAt: Date,
  ): Promise<number>;
  /** Each campaign (a DRAFT of the test) gets its new audience, in one
   *  transaction. */
  replaceTestAudiences(
    accountId: string,
    audiences: Map<string, RecipientData[]>,
  ): Promise<void>;
  renameTest(
    accountId: string,
    abTestId: string,
    name: string,
  ): Promise<number>;
  /** Which of `contactIds` a variation of the test already has, leaving
   *  out the campaigns `except`. */
  findTaken(
    accountId: string,
    abTestId: string,
    contactIds: string[],
    except: string[],
  ): Promise<AbTaken[]>;
  listRecipients(
    accountId: string,
    campaignId: string,
    query: RecipientPageQuery,
  ): Promise<{ recipients: EmailRecipient[]; next: string | null }>;
  /** The campaigns in `from` become PAUSED with `reason`. */
  pauseAll(
    accountId: string,
    from: EmailCampaignStatus[],
    reason: EmailCampaignPauseReason,
  ): Promise<number>;
  /** E-mails the account's campaigns sent since `since`, the ones in flight
   *  included. */
  countSentSince(accountId: string, since: Date): Promise<number>;
}
