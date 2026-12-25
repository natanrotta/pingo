import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  EmailClick,
  IEmailSendQueue,
} from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import type { IJobQueue } from "@shared/provider";

export const EMAIL_SEND_QUEUE = "email-send";
export const EMAIL_CAMPAIGN_START_QUEUE = "email-campaign-start";
export const EMAIL_CLICK_QUEUE = "email-click";

export interface EmailSendJob {
  accountId: string;
}

export interface EmailCampaignStartJob {
  campaignId: string;
}

export interface EmailClickJob {
  accountId: string;
  emailId: string;
  /** ISO 8601. */
  at: string;
}

@injectable()
export class JobEmailSendQueue implements IEmailSendQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  sendFor(accountId: string, runAt?: Date): Promise<void> {
    const job: EmailSendJob = { accountId };
    return this.queue.enqueue(EMAIL_SEND_QUEUE, job, { key: accountId, runAt });
  }

  startAt(campaignId: string, scheduledAt: Date): Promise<void> {
    const job: EmailCampaignStartJob = { campaignId };
    // One job per date: a new date is another job, the old one finds the
    // campaign moved.
    return this.queue.enqueue(EMAIL_CAMPAIGN_START_QUEUE, job, {
      key: `${campaignId}@${scheduledAt.toISOString()}`,
      runAt: scheduledAt,
    });
  }

  tellClickAt(
    { accountId, emailId, at }: EmailClick,
    runAt: Date,
  ): Promise<void> {
    const job: EmailClickJob = { accountId, emailId, at: at.toISOString() };
    return this.queue.enqueue(EMAIL_CLICK_QUEUE, job, {
      key: `${accountId}/${emailId}@${job.at}`,
      runAt,
    });
  }
}
