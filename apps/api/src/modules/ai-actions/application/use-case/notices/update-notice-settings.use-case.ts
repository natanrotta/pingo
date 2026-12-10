import { inject, injectable } from "tsyringe";
import type { AiNoticeSettingsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdateNoticeSettingsDTO } from "@modules/ai-actions/application/dto/notice-settings.dto";
import { NoticeMessageBuilder } from "@modules/ai-actions/application/service/notice-message.builder";
import { NoticeSettings } from "@modules/ai-actions/domain/entity/notice-settings.entity";
import type { INoticeChannel } from "@modules/ai-actions/domain/provider/notice-channel.interface";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import {
  areNoticeWordsValid,
  noticeBodyProblems,
} from "@modules/ai-actions/domain/value-object/notice-message";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import { BadRequestError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { toNoticeSettingsDTO } from "./notice-settings-view";

export const noticeBodyInvalid = (
  problems: ReturnType<typeof noticeBodyProblems>,
): BadRequestError =>
  new BadRequestError(
    "The approval message is not valid",
    { problems },
    ErrorCodes.AI_NOTICE_BODY_INVALID,
  );

export const noticeWordsInvalid = (): BadRequestError =>
  new BadRequestError(
    "The two answers must be one word each, and different",
    undefined,
    ErrorCodes.AI_NOTICE_WORDS_INVALID,
  );

/**
 * Saves the two switches, the approval message and the two answers. The
 * message keeps what the person needs to answer (D25), and the two words are
 * checked as they will be used: the new ones with the ones that stay. A value
 * equal to the default is stored as none, so it follows the account's language.
 */
@injectable()
export class UpdateNoticeSettingsUseCase {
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

  async execute(
    accountId: string,
    changes: UpdateNoticeSettingsDTO,
  ): Promise<AiNoticeSettingsDTO> {
    const [stored, language] = await Promise.all([
      this.settings.find(accountId),
      this.channel.languageOf(accountId),
    ]);
    const current = stored ?? NoticeSettings.empty(accountId);
    const defaults = this.builder.defaults(language);
    const orDefault = (
      value: string | null | undefined,
      fallback: string,
    ): string | null | undefined => (value === fallback ? null : value);

    const body = orDefault(changes.body, defaults.body);
    if (body) {
      const problems = noticeBodyProblems(body);
      if (problems.length > 0) throw noticeBodyInvalid(problems);
    }
    const yesWord = orDefault(changes.yesWord, defaults.yes);
    const noWord = orDefault(changes.noWord, defaults.no);
    if (yesWord !== undefined || noWord !== undefined) {
      const yes =
        (yesWord === undefined ? current.yesWord : yesWord) ?? defaults.yes;
      const no =
        (noWord === undefined ? current.noWord : noWord) ?? defaults.no;
      if (!areNoticeWordsValid(yes, no)) throw noticeWordsInvalid();
    }

    const [saved, notifier] = await Promise.all([
      this.settings.savePreferences(accountId, {
        approvalsOn: changes.approvalsOn,
        handoffsOn: changes.handoffsOn,
        body,
        yesWord,
        noWord,
      }),
      this.devices.findNotifier(accountId),
    ]);
    return toNoticeSettingsDTO(
      saved,
      notifier,
      this.builder,
      language,
      new Date(),
    );
  }
}
