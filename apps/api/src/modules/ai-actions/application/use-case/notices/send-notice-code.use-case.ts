import { randomInt, randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import {
  AI_NOTICE_CODE_LENGTH,
  type AiNoticeSettingsDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { NoticeMessageBuilder } from "@modules/ai-actions/application/service/notice-message.builder";
import {
  NOTICE_CODE_TTL_MS,
  NoticeSettings,
} from "@modules/ai-actions/domain/entity/notice-settings.entity";
import type { INoticeChannel } from "@modules/ai-actions/domain/provider/notice-channel.interface";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import {
  BadRequestError,
  ConflictError,
  TooManyRequestsError,
} from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { toNoticeSettingsDTO } from "./notice-settings-view";

export const notifierNotConnected = (): ConflictError =>
  new ConflictError(
    "The notifier is not connected",
    undefined,
    ErrorCodes.AI_NOTIFIER_NOT_CONNECTED,
  );

const phoneIsNotifier = (): BadRequestError =>
  new BadRequestError(
    "This is the notifier's own number",
    undefined,
    ErrorCodes.AI_NOTICE_PHONE_IS_NOTIFIER,
  );

/** What is stored of a code: a keyed hash, of this account and this number
 *  only. The code itself is in the message and nowhere else. */
export const noticeCodeHash = (
  cipher: IContentCipher,
  accountId: string,
  phone: string,
  code: string,
): string => cipher.fingerprint(`ai-notice-code:${accountId}:${phone}:${code}`);

/**
 * Sends a verification code to the number the user typed, through the
 * notifier (D24). The number in use stays until the new one is confirmed. One
 * code a minute per account; a new code replaces the one before. The code and
 * the number are never logged.
 */
@injectable()
export class SendNoticeCodeUseCase {
  constructor(
    @inject(DI_TOKENS.NoticeSettingsRepository)
    private readonly settings: INoticeSettingsRepository,
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.NoticeChannel)
    private readonly channel: INoticeChannel,
    @inject(NoticeMessageBuilder)
    private readonly builder: NoticeMessageBuilder,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(input: {
    accountId: string;
    userId: string;
    /** Digits, with the country code. */
    phone: string;
  }): Promise<AiNoticeSettingsDTO> {
    const { accountId, userId } = input;
    const now = new Date();
    const [stored, notifier, language] = await Promise.all([
      this.settings.find(accountId),
      this.devices.findNotifier(accountId),
      this.channel.languageOf(accountId),
    ]);
    if (!notifier?.isConnected) throw notifierNotConnected();
    if (input.phone === notifier.identifier) throw phoneIsNotifier();
    const current = stored ?? NoticeSettings.empty(accountId);
    if (current.nextCodeAt(now)) {
      throw new TooManyRequestsError(
        "A code was sent a moment ago",
        undefined,
        ErrorCodes.AI_NOTICE_CODE_TOO_SOON,
      );
    }

    const code = randomInt(0, 10 ** AI_NOTICE_CODE_LENGTH)
      .toString()
      .padStart(AI_NOTICE_CODE_LENGTH, "0");
    const expiresAt = new Date(now.getTime() + NOTICE_CODE_TTL_MS);
    const sent = await this.channel.send({
      accountId,
      deviceId: notifier.id,
      phone: input.phone,
      text: this.builder.code(code, language),
      key: `ai-notice-code:${randomUUID()}`,
      expiresAt,
    });
    // WhatsApp may address the number in another form than the one typed.
    if (sent.phone === notifier.identifier) throw phoneIsNotifier();
    const saved = await this.settings.startVerification(accountId, {
      pendingPhone: sent.phone,
      codeHash: noticeCodeHash(this.cipher, accountId, sent.phone, code),
      expiresAt,
      sentAt: now,
    });
    this.logger.info({ accountId, userId }, "notice number: code sent");
    return toNoticeSettingsDTO(saved, notifier, this.builder, language, now);
  }
}
