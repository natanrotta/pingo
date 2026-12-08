import { inject, injectable } from "tsyringe";
import type { AiNoticeSettingsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { NoticeMessageBuilder } from "@modules/ai-actions/application/service/notice-message.builder";
import { NoticeSettings } from "@modules/ai-actions/domain/entity/notice-settings.entity";
import type { INoticeChannel } from "@modules/ai-actions/domain/provider/notice-channel.interface";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import { toNoticeSettingsDTO } from "./notice-settings-view";

/** Configurações › Aprovações: the notifier, the user's number, what is sent
 *  and the approval message. An account that never saved one reads the
 *  defaults. */
@injectable()
export class GetNoticeSettingsUseCase {
  constructor(
    @inject(DI_TOKENS.NoticeSettingsRepository)
    private readonly settings: INoticeSettingsRepository,
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.NoticeChannel)
    private readonly channel: INoticeChannel,
    @inject(NoticeMessageBuilder)
    private readonly builder: NoticeMessageBuilder,
  ) {}

  async execute(accountId: string): Promise<AiNoticeSettingsDTO> {
    const [settings, notifier, language] = await Promise.all([
      this.settings.find(accountId),
      this.devices.findNotifier(accountId),
      this.channel.languageOf(accountId),
    ]);
    return toNoticeSettingsDTO(
      settings ?? NoticeSettings.empty(accountId),
      notifier,
      this.builder,
      language,
      new Date(),
    );
  }
}
