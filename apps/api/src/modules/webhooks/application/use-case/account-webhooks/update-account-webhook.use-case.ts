import { inject, injectable } from "tsyringe";
import type { AccountWebhookSavedDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import type { UpdateAccountWebhookDTO } from "@modules/webhooks/application/dto/account-webhook.dto";
import { newAccountWebhookSecret } from "@modules/webhooks/application/service/account-webhook-secret.generator";
import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import type { IEventDeliveryQueue } from "@modules/webhooks/domain/provider/event-delivery-queue.interface";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import {
  accountWebhookNotFound,
  assertAccountPipelines,
} from "./account-webhook-errors";

/** Changes what a webhook hears, or pauses it and starts it again. Started
 *  again, what it was owed before the pause goes out, and what happened during
 *  it does not. Another URL has another secret, answered here once: who had
 *  the old address must not be able to sign for the new one. What waited for
 *  the old one goes to it, within the same attempt budget. */
@injectable()
export class UpdateAccountWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.EventDeliveryQueue)
    private readonly queue: IEventDeliveryQueue,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(
    accountId: string,
    id: string,
    change: UpdateAccountWebhookDTO,
    userId: string,
  ): Promise<AccountWebhookSavedDTO> {
    const current = await this.webhooks.findById(accountId, id);
    if (!current) throw accountWebhookNotFound();
    await assertAccountPipelines(
      this.pipelines,
      accountId,
      change.pipelineIds ?? [],
      current.pipelineIds,
    );
    const secret =
      change.url !== undefined && change.url !== current.url
        ? newAccountWebhookSecret()
        : undefined;
    const webhook = await this.webhooks.update(
      accountId,
      id,
      {
        ...change,
        ...(secret && {
          sealedSecret: this.cipher.seal(
            accountWebhookSecretContext(id),
            secret,
          ),
        }),
      },
      userId,
    );
    if (!webhook) throw accountWebhookNotFound();
    if (secret || change.paused === false) {
      await this.queue.deliver({ accountId, webhookId: id });
    }
    // What changed, never the URL: it can carry a token.
    this.logger.info(
      { accountId, userId, webhookId: id, changed: Object.keys(change) },
      "account webhook updated",
    );
    return { webhook: webhook.toJSON(), ...(secret && { secret }) };
  }
}
