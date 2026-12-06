import { inject, injectable } from "tsyringe";
import {
  DEFAULT_EMAIL_DAILY_LIMIT,
  type EmailQuotaDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import {
  nextUtcDay,
  utcDayStart,
} from "@modules/email-marketing/domain/value-object/email-schedule";
import { CAMPAIGN_LIST_LIMIT } from "./list-email-campaigns.use-case";

/** "Cota de hoje N/100": what the account's campaigns sent in the UTC day
 *  (Pingo's own count; the send job also asks MillionSend, which counts test
 *  sends and other apps), and none left once MillionSend said it is over. */
@injectable()
export class GetEmailQuotaUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
  ) {}

  async execute(accountId: string, now = new Date()): Promise<EmailQuotaDTO> {
    const [connection, sentToday, sending] = await Promise.all([
      this.connections.find(accountId),
      this.campaigns.countSentSince(accountId, utcDayStart(now)),
      this.campaigns.list(
        accountId,
        { status: "SENDING" },
        CAMPAIGN_LIST_LIMIT,
      ),
    ]);
    const dailyLimit = connection?.dailyLimit ?? DEFAULT_EMAIL_DAILY_LIMIT;
    const exhausted =
      connection?.quotaResetsAt !== null &&
      connection?.quotaResetsAt !== undefined &&
      connection.quotaResetsAt.getTime() > now.getTime();
    return {
      connected: connection !== null,
      sentToday,
      dailyLimit,
      remaining: exhausted ? 0 : Math.max(0, dailyLimit - sentToday),
      resetsAt: nextUtcDay(now).toISOString(),
      sendingCampaigns: sending.length,
    };
  }
}
