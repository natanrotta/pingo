import { inject, injectable } from "tsyringe";
import { ACCOUNT_WEBHOOK_MAX_DEAD_IN_A_ROW } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { renderAccountWebhookPausedEmail } from "@modules/webhooks/application/service/account-webhook-paused-email.template";
import {
  type DeliveryOutcome,
  type Destination,
  LineDeliverer,
  type NoDestination,
} from "@modules/webhooks/application/service/line-deliverer";
import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import type { WebhookDelivery } from "@modules/webhooks/domain/entity/webhook-delivery.entity";
import type {
  IWebhookSender,
  WebhookResult,
} from "@modules/webhooks/domain/provider/webhook-sender.interface";
import type { IAccountWebhooksRepository } from "@modules/webhooks/domain/repository/account-webhooks-repository.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import type { AccountWebhookWork } from "@modules/webhooks/domain/value-object/delivery-work";
import type {
  AppConfig,
  IContentCipher,
  ILoggerProvider,
  IMailProvider,
} from "@shared/provider";

/** What a receiver answers when it is not there any more. */
const GONE = 410;
/** What it answers to a signature it does not know. */
const NOT_SIGNED_FOR_IT = [401, 403];

/**
 * Sends what one webhook of the account is owed, in order. Too many given up
 * in a row, or an address that says it is gone, pause it, and the ADMINs get
 * one e-mail.
 */
@injectable()
export class DeliverAccountWebhooksUseCase extends LineDeliverer<AccountWebhookWork> {
  constructor(
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    deliveries: IWebhookDeliveriesRepository,
    @inject(DI_TOKENS.AccountWebhooksRepository)
    private readonly webhooks: IAccountWebhooksRepository,
    @inject(DI_TOKENS.WebhookSender)
    sender: IWebhookSender,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.MailProvider)
    private readonly mail: IMailProvider,
    @inject(DI_TOKENS.AppConfig)
    private readonly appConfig: AppConfig,
    @inject(DI_TOKENS.LoggerProvider)
    logger: ILoggerProvider,
  ) {
    super(deliveries, sender, appConfig, logger);
  }

  protected async destinationOf({
    accountId,
    webhookId,
  }: AccountWebhookWork): Promise<Destination | NoDestination> {
    const webhook = await this.webhooks.findById(accountId, webhookId);
    if (!webhook) return "no_url";
    const secret = this.cipher.open(
      accountWebhookSecretContext(webhookId),
      webhook.sealedSecret,
    );
    return secret
      ? { url: webhook.url, secret, receiverSecret: secret }
      : "unreadable";
  }

  /** A new URL has a new secret, and the receiver is given it a moment later. */
  protected override mayPass(
    refusal: Extract<WebhookResult, { ok: false }>,
  ): boolean {
    return (
      super.mayPass(refusal) ||
      NOT_SIGNED_FOR_IT.includes(refusal.statusCode ?? 0)
    );
  }

  protected override async settled(
    { work }: WebhookDelivery<AccountWebhookWork>,
    outcome: DeliveryOutcome,
  ): Promise<void> {
    if (outcome.delivered) {
      await this.webhooks.recordDelivered(work);
      return;
    }
    const paused = await this.webhooks.recordDead(work, {
      gone: outcome.statusCode === GONE,
      max: ACCOUNT_WEBHOOK_MAX_DEAD_IN_A_ROW,
    });
    if (paused) await this.warnAdmins(work, paused);
  }

  /** Only once: the pause happened. A mail that does not go out is not worth
   *  holding the webhook's line, and the screen says it is paused. */
  private async warnAdmins(
    { accountId, webhookId }: AccountWebhookWork,
    reason: "failures" | "gone",
  ): Promise<void> {
    const webhook = await this.webhooks.findById(accountId, webhookId);
    if (!webhook) return;
    const frontend = this.appConfig.FRONTEND_URL.replace(/\/$/, "");
    for (const admin of await this.webhooks.listAdmins(accountId)) {
      const { subject, html, text } = renderAccountWebhookPausedEmail({
        userName: admin.name,
        host: new URL(webhook.url).host,
        reason,
        failures: ACCOUNT_WEBHOOK_MAX_DEAD_IN_A_ROW,
        settingsUrl: `${frontend}/settings?tab=webhooks`,
        logoUrl: `${frontend}/pingo-icon.svg`,
        locale: admin.language,
      });
      try {
        await this.mail.send({ to: admin.email, subject, html, text });
      } catch (error) {
        this.logger.error(
          {
            accountId,
            webhookId,
            error: error instanceof Error ? error.name : "unknown",
          },
          "the pause of a webhook was not e-mailed",
        );
      }
    }
  }
}
