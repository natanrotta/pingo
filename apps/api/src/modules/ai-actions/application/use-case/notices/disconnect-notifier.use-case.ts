import { inject, injectable } from "tsyringe";
import type { AiNoticeSettingsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import type { IWhatsAppGateway } from "@modules/devices/domain/provider/whatsapp-gateway.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import type { IStorageProvider } from "@shared/provider/storage-provider.interface";
import { deleteDeviceFiles } from "@shared/util/stored-folders";
import { GetNoticeSettingsUseCase } from "./get-notice-settings.use-case";

/**
 * Unlinks the notifier's number and removes it with everything it stored. The
 * user's verified number and the message stay: the requests are only in the
 * dashboard until another notifier is paired. If the connector does not
 * answer, nothing is removed: the keys would be left with no session to
 * unlink them.
 */
@injectable()
export class DisconnectNotifierUseCase {
  constructor(
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.NoticeSettingsRepository)
    private readonly settings: INoticeSettingsRepository,
    @inject(DI_TOKENS.WhatsAppGateway)
    private readonly gateway: IWhatsAppGateway,
    @inject(DI_TOKENS.StorageProvider)
    private readonly storage: IStorageProvider,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
    @inject(GetNoticeSettingsUseCase)
    private readonly read: GetNoticeSettingsUseCase,
  ) {}

  async execute(
    accountId: string,
    userId: string,
  ): Promise<AiNoticeSettingsDTO> {
    const notifier = await this.devices.findNotifier(accountId);
    if (notifier) {
      await this.gateway.logout(notifier.id);
      await this.devices.deleteNotifier(accountId);
      // The next notifier has a new log of events.
      await this.settings.resetReplyCursor(accountId);
      await deleteDeviceFiles(
        this.storage,
        this.logger,
        accountId,
        notifier.id,
      );
      this.logger.info(
        { accountId, userId, deviceId: notifier.id },
        "notifier removed",
      );
    }
    return this.read.execute(accountId);
  }
}
