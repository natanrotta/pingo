import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import type { IEmailSendsRepository } from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/**
 * The `email-campaign-start` job, at the campaign's scheduled time: a
 * campaign still SCHEDULED for now becomes SENDING, and its account's sends
 * are asked for. One moved to a later date, unscheduled or canceled is left
 * alone (its own job, if any, comes later).
 */
@injectable()
export class StartScheduledEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailSendsRepository)
    private readonly sends: IEmailSendsRepository,
    @inject(DI_TOKENS.EmailSendQueue)
    private readonly queue: IEmailSendQueue,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(campaignId: string, now = new Date()): Promise<boolean> {
    const accountId = await this.sends.startDueInternal(campaignId, now);
    if (!accountId) return false;
    this.logger.info({ accountId, campaignId }, "scheduled campaign started");
    await this.queue.sendFor(accountId);
    return true;
  }
}
