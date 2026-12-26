import { inject, injectable } from "tsyringe";
import {
  sampleAccountEvent,
  type TestWebhookResponseDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { TestAccountWebhookDTO } from "@modules/webhooks/application/dto/account-webhook.dto";
import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import type { IWebhookSender } from "@modules/webhooks/domain/provider/webhook-sender.interface";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import { InternalError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { accountWebhookNotFound } from "./account-webhook-errors";

/**
 * "Testar": POSTs the example of an event to the saved URL, once, signed like
 * a real one and marked `test`. Nothing is queued or retried, a failure does
 * not count, and the receiver's body is never read. A paused one can be tested:
 * that is how its owner finds out it works again.
 */
@injectable()
export class TestAccountWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
    @inject(DI_TOKENS.WebhookSender)
    private readonly sender: IWebhookSender,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(
    accountId: string,
    id: string,
    { eventType }: TestAccountWebhookDTO,
    userId: string,
  ): Promise<TestWebhookResponseDTO> {
    const webhook = await this.webhooks.findById(accountId, id);
    if (!webhook) throw accountWebhookNotFound();
    const secret = this.cipher.open(
      accountWebhookSecretContext(id),
      webhook.sealedSecret,
    );
    if (!secret) {
      // A real delivery would fail the same way ("unreadable").
      throw new InternalError(
        "Webhook secret unreadable",
        undefined,
        ErrorCodes.INTERNAL_ERROR,
      );
    }

    const startedAt = Date.now();
    const result = await this.sender.send({
      url: webhook.url,
      secret,
      receiverSecret: secret,
      event: {
        ...sampleAccountEvent(eventType, new Date(startedAt).toISOString()),
        test: true,
      },
    });
    const response: TestWebhookResponseDTO = {
      delivered: result.ok,
      statusCode: result.statusCode,
      error: result.ok
        ? null
        : result.error === "stale"
          ? "blocked_url"
          : result.error,
      // Only a delivery says how long it took: the time of a failure would
      // tell how far an address the customer cannot see answers from.
      latencyMs: result.ok ? Date.now() - startedAt : null,
    };
    // Never the URL: it identifies the customer's infra, and can carry a token.
    this.logger.info(
      {
        accountId,
        userId,
        webhookId: id,
        eventType,
        delivered: response.delivered,
        status: response.statusCode,
        error: response.error,
      },
      "account webhook test sent",
    );
    return response;
  }
}
