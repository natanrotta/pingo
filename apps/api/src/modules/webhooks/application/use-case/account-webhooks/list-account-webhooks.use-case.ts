import { inject, injectable } from "tsyringe";
import type { AccountWebhookDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";

@injectable()
export class ListAccountWebhooksUseCase {
  constructor(
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
  ) {}

  async execute(accountId: string): Promise<AccountWebhookDTO[]> {
    return (await this.webhooks.list(accountId)).map((webhook) =>
      webhook.toJSON(),
    );
  }
}
