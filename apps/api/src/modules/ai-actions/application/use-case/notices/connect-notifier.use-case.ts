import { randomBytes } from "node:crypto";
import { inject, injectable } from "tsyringe";
import type { AiNoticeSettingsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IWhatsAppGateway } from "@modules/devices/domain/provider/whatsapp-gateway.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { GetNoticeSettingsUseCase } from "./get-notice-settings.use-case";

/**
 * Asks for the account's notifier to be up: the first time it is created and
 * its pairing starts (the QR is read with `GetNotifierQrUseCase`), afterwards
 * its saved session comes back. It is the pairing of any QR code device, on a
 * session that is no device of the account (D23).
 */
@injectable()
export class ConnectNotifierUseCase {
  constructor(
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.WhatsAppGateway)
    private readonly gateway: IWhatsAppGateway,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
    @inject(GetNoticeSettingsUseCase)
    private readonly read: GetNoticeSettingsUseCase,
  ) {}

  async execute(
    accountId: string,
    userId: string,
  ): Promise<AiNoticeSettingsDTO> {
    const notifier = await this.devices.ensureNotifier(
      accountId,
      // Never used: a notifier has no webhook. The column asks for one.
      randomBytes(32).toString("hex"),
    );
    await this.gateway.connect(notifier.id);
    this.logger.info(
      { accountId, userId, deviceId: notifier.id },
      "notifier connection asked",
    );
    // The connector has already saved the new status.
    return this.read.execute(accountId);
  }
}
