import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { accountWebhookNotFound } from "./account-webhook-errors";

/** Its deliveries go with it, the ones waiting too. */
@injectable()
export class DeleteAccountWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(accountId: string, id: string, userId: string): Promise<void> {
    if (!(await this.webhooks.delete(accountId, id, userId))) {
      throw accountWebhookNotFound();
    }
    this.logger.info(
      { accountId, userId, webhookId: id },
      "account webhook deleted",
    );
  }
}
