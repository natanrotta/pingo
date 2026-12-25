import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import {
  type Destination,
  LineDeliverer,
  type NoDestination,
} from "@modules/webhooks/application/service/line-deliverer";
import { sealedReceiverSecretOf } from "@modules/webhooks/application/use-case/webhooks/receiver-secret";
import type { IWebhookSender } from "@modules/webhooks/domain/provider/webhook-sender.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import type { DeliveryWork } from "@modules/webhooks/domain/value-object/delivery-work";
import type { AppConfig } from "@shared/provider/app-config.interface";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Sends what one URL of a device is owed, in order. */
@injectable()
export class DeliverWebhooksUseCase extends LineDeliverer<DeliveryWork> {
  constructor(
    @inject(DI_TOKENS.WebhookDeliveriesRepository)
    deliveries: IWebhookDeliveriesRepository,
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devicesRepository: IDevicesRepository,
    @inject(DI_TOKENS.WebhookSender)
    sender: IWebhookSender,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.AppConfig)
    config: AppConfig,
    @inject(DI_TOKENS.LoggerProvider)
    logger: ILoggerProvider,
  ) {
    super(deliveries, sender, config, logger);
  }

  protected async destinationOf({
    deviceId,
    hook,
  }: DeliveryWork): Promise<Destination | NoDestination> {
    const device = await this.devicesRepository.findByIdInternal(deviceId);
    const url = device?.webhooks[hook];
    if (!device?.webhookSecret || !url) return "no_url";

    const sealed = sealedReceiverSecretOf(device, hook);
    const receiverSecret =
      sealed && this.cipher.open(sealed.context, sealed.secret);
    if (sealed && !receiverSecret) return "unreadable";
    return { url, secret: device.webhookSecret, receiverSecret };
  }
}
