import {
  EMAIL_RECIPIENT_STATUSES,
  type EmailAbTestRefDTO,
  type EmailCampaignCountsDTO,
  type EmailCampaignDTO,
  type EmailCampaignPauseReason,
  type EmailCampaignStatus,
} from "@pingo/shared-types";
import {
  campaignMetrics,
  type EmailCampaignTally,
} from "../value-object/email-campaign-metrics";

/** What the campaign sends: the template's, copied when it was scheduled or
 *  started. */
export interface EmailCampaignCopy {
  subject: string;
  preheader: string | null;
  ctaUrl: string;
  html: string;
}

export interface EmailCampaignProps {
  id: string;
  accountId: string;
  name: string;
  templateId: string;
  templateName: string;
  templateDeleted: boolean;
  /** `null` while it is a draft. */
  copy: EmailCampaignCopy | null;
  abTest: EmailAbTestRefDTO | null;
  status: EmailCampaignStatus;
  pausedReason: EmailCampaignPauseReason | null;
  scheduledAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  counts: EmailCampaignCountsDTO;
  /** The dates the recipients reached (sent, delivered, opened...). */
  tally: EmailCampaignTally;
}

export const emptyCampaignCounts = (): EmailCampaignCountsDTO => ({
  ...(Object.fromEntries(
    EMAIL_RECIPIENT_STATUSES.map((status) => [status, 0]),
  ) as Omit<EmailCampaignCountsDTO, "total">),
  total: 0,
});

/** A template sent to contacts of the account, or a variation of a test. */
export class EmailCampaign {
  constructor(private readonly props: EmailCampaignProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get name(): string {
    return this.props.name;
  }

  get templateId(): string {
    return this.props.templateId;
  }

  get copy(): EmailCampaignCopy | null {
    return this.props.copy;
  }

  get abTest(): EmailAbTestRefDTO | null {
    return this.props.abTest;
  }

  get status(): EmailCampaignStatus {
    return this.props.status;
  }

  get scheduledAt(): Date | null {
    return this.props.scheduledAt;
  }

  get startedAt(): Date | null {
    return this.props.startedAt;
  }

  get counts(): EmailCampaignCountsDTO {
    return this.props.counts;
  }

  /** Still to be sent: queued, or claimed and in flight. */
  get remaining(): number {
    return this.props.counts.QUEUED + this.props.counts.SENDING;
  }

  public toJSON(): EmailCampaignDTO {
    const { copy } = this.props;
    return {
      id: this.props.id,
      name: this.props.name,
      templateId: this.props.templateId,
      templateName: this.props.templateName,
      templateDeleted: this.props.templateDeleted,
      subject: copy?.subject ?? null,
      preheader: copy?.preheader ?? null,
      ctaUrl: copy?.ctaUrl ?? null,
      abTest: this.props.abTest,
      status: this.props.status,
      pausedReason: this.props.pausedReason,
      scheduledAt: this.props.scheduledAt?.toISOString() ?? null,
      startedAt: this.props.startedAt?.toISOString() ?? null,
      completedAt: this.props.completedAt?.toISOString() ?? null,
      createdAt: this.props.createdAt.toISOString(),
      updatedAt: this.props.updatedAt.toISOString(),
      counts: this.props.counts,
      metrics: campaignMetrics(this.props.counts, this.props.tally),
    };
  }
}
