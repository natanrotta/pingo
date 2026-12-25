import type {
  EmailClick,
  IEmailSendQueue,
} from "@modules/email-marketing/domain/provider/email-send-queue.interface";

/** Records what was asked of the queue; nothing runs. */
export class FakeEmailSendQueue implements IEmailSendQueue {
  readonly sends: { accountId: string; runAt?: Date }[] = [];
  readonly starts: { campaignId: string; scheduledAt: Date }[] = [];

  sendFor = vi.fn(async (accountId: string, runAt?: Date) => {
    this.sends.push({ accountId, ...(runAt ? { runAt } : {}) });
  });

  readonly clicks: { click: EmailClick; runAt: Date }[] = [];

  tellClickAt = vi.fn(async (click: EmailClick, runAt: Date) => {
    this.clicks.push({ click, runAt });
  });

  startAt = vi.fn(async (campaignId: string, scheduledAt: Date) => {
    this.starts.push({ campaignId, scheduledAt });
  });
}
