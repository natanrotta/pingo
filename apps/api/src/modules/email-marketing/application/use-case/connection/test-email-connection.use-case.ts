import { inject, injectable } from "tsyringe";
import {
  DEFAULT_EMAIL_DAILY_LIMIT,
  type EmailConnectionCheckDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import {
  markInvalidOnRefusal,
  openConnection,
} from "@modules/email-marketing/application/service/connection-key";
import { emailDomainNotVerified } from "@modules/email-marketing/application/service/email-errors";
import { sendingDomainFor } from "@modules/email-marketing/domain/value-object/sending-domain";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

/**
 * "Testar conexão": the stored key and the sender's domain, asked again. A
 * refused key marks the connection INVALID (422); a taken one makes it ACTIVE
 * again and stores the plan's daily quota (the user's limit is lowered to it
 * when above). A sender's domain that can no longer
 * send loses its verification date, and the answer is the 422 with the
 * domains that can.
 */
@injectable()
export class TestEmailConnectionUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
    @inject(DI_TOKENS.EmailSendQueue)
    private readonly sendQueue: IEmailSendQueue,
  ) {}

  async execute(accountId: string): Promise<EmailConnectionCheckDTO> {
    const { connection, apiKey } = await openConnection(
      this.connections,
      accountId,
    );
    const account = await markInvalidOnRefusal(
      this.connections,
      accountId,
      () => this.provider.checkAccount(apiKey),
    );
    const dailyLimit = account.dailyLimit ?? DEFAULT_EMAIL_DAILY_LIMIT;
    const domain = sendingDomainFor(connection.fromEmail, account.domains);
    await this.connections.recordCheck(accountId, {
      status: "ACTIVE",
      planDailyLimit: dailyLimit,
      domainVerified: domain !== null,
    });
    // An ACTIVE check clears the pauses: what was waiting sends now.
    await this.sendQueue.sendFor(accountId);
    if (!domain) {
      throw emailDomainNotVerified(
        account.domains
          .filter((candidate) => candidate.canSendCampaigns)
          .map((candidate) => candidate.name),
      );
    }
    return {
      ok: true,
      domain: domain.name,
      dailyLimit,
      sentToday: account.sentToday,
      resetsAt: account.resetsAt?.toISOString() ?? null,
    };
  }
}
