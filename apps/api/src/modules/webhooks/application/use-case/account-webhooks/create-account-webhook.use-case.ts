import { randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import {
  type AccountWebhookCreatedDTO,
  MAX_ACCOUNT_WEBHOOKS,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import type { CreateAccountWebhookDTO } from "@modules/webhooks/application/dto/account-webhook.dto";
import { newAccountWebhookSecret } from "@modules/webhooks/application/service/account-webhook-secret.generator";
import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import { ConflictError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { assertAccountPipelines } from "./account-webhook-errors";

/** A new URL that hears the account, from now on. Its secret is answered here
 *  and never again. */
@injectable()
export class CreateAccountWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(
    accountId: string,
    { url, eventTypes, pipelineIds }: CreateAccountWebhookDTO,
    userId: string,
  ): Promise<AccountWebhookCreatedDTO> {
    await assertAccountPipelines(this.pipelines, accountId, pipelineIds);
    const id = randomUUID();
    const secret = newAccountWebhookSecret();
    const webhook = await this.webhooks.create(
      {
        id,
        accountId,
        url,
        sealedSecret: this.cipher.seal(accountWebhookSecretContext(id), secret),
        eventTypes,
        pipelineIds,
      },
      MAX_ACCOUNT_WEBHOOKS,
    );
    if (!webhook) {
      throw new ConflictError(
        "The account has the maximum of webhooks",
        undefined,
        ErrorCodes.ACCOUNT_WEBHOOK_LIMIT,
      );
    }
    // Never the URL: it can carry a token.
    this.logger.info(
      { accountId, userId, webhookId: id },
      "account webhook created",
    );
    return { webhook: webhook.toJSON(), secret };
  }
}
