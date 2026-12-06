import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailSendsRepository } from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Scheduled campaigns started in a tick. */
export const PROMOTE_BATCH = 100;

/**
 * The `email-schedule-promote` loop: SCHEDULED campaigns whose time came
 * become SENDING. Apart from the send rounds, so a busy round never delays a
 * schedule; two processes promoting together each take different rows.
 */
@injectable()
export class PromoteScheduledEmailCampaignsUseCase {
  constructor(
    @inject(DI_TOKENS.EmailSendsRepository)
    private readonly sends: IEmailSendsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(now = new Date()): Promise<number> {
    const promoted = await this.sends.promoteDueInternal(now, PROMOTE_BATCH);
    if (promoted > 0) {
      this.logger.info({ promoted }, "scheduled campaigns started");
    }
    return promoted;
  }
}
