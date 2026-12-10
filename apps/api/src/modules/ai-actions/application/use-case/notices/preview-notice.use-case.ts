import { inject, injectable } from "tsyringe";
import type { AiNoticePreviewDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { PreviewNoticeDTO } from "@modules/ai-actions/application/dto/notice-settings.dto";
import { NoticeMessageBuilder } from "@modules/ai-actions/application/service/notice-message.builder";
import type { INoticeChannel } from "@modules/ai-actions/domain/provider/notice-channel.interface";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import {
  areNoticeWordsValid,
  noticeBodyProblems,
} from "@modules/ai-actions/domain/value-object/notice-message";
import {
  noticeBodyInvalid,
  noticeWordsInvalid,
} from "./update-notice-settings.use-case";

/**
 * One of the three notices as it would arrive, about an example request: with
 * what is on the form when it is given, else with what the account saved. The
 * same checks as saving, so what the preview shows can be saved.
 */
@injectable()
export class PreviewNoticeUseCase {
  constructor(
    @inject(DI_TOKENS.NoticeSettingsRepository)
    private readonly settings: INoticeSettingsRepository,
    @inject(DI_TOKENS.NoticeChannel)
    private readonly channel: INoticeChannel,
    @inject(NoticeMessageBuilder)
    private readonly builder: NoticeMessageBuilder,
  ) {}

  async execute(
    accountId: string,
    input: PreviewNoticeDTO,
  ): Promise<AiNoticePreviewDTO> {
    const [stored, language] = await Promise.all([
      this.settings.find(accountId),
      this.channel.languageOf(accountId),
    ]);
    const wording = {
      body: input.body ?? stored?.body ?? null,
      yesWord: input.yesWord ?? stored?.yesWord ?? null,
      noWord: input.noWord ?? stored?.noWord ?? null,
    };
    if (wording.body) {
      const problems = noticeBodyProblems(wording.body);
      if (problems.length > 0) throw noticeBodyInvalid(problems);
    }
    const words = this.builder.words(wording, language);
    if (!areNoticeWordsValid(words.yes, words.no)) throw noticeWordsInvalid();
    return {
      text: this.builder.compose(
        input.type,
        this.builder.sample(input.type, language),
        wording,
        language,
      ),
    };
  }
}
