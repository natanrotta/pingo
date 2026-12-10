import { timingSafeEqual } from "node:crypto";
import { inject, injectable } from "tsyringe";
import type { AiNoticeSettingsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { NOTICE_CODE_MAX_ATTEMPTS } from "@modules/ai-actions/domain/entity/notice-settings.entity";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import { BadRequestError, TooManyRequestsError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { GetNoticeSettingsUseCase } from "./get-notice-settings.use-case";
import { noticeCodeHash } from "./send-notice-code.use-case";

const invalid = (): BadRequestError =>
  new BadRequestError(
    "Wrong or expired code",
    undefined,
    ErrorCodes.AI_NOTICE_CODE_INVALID,
  );

const tooManyAttempts = (): TooManyRequestsError =>
  new TooManyRequestsError(
    "Too many wrong codes: ask for a new one",
    undefined,
    ErrorCodes.AI_NOTICE_CODE_ATTEMPTS,
  );

const sameHash = (a: string, b: string): boolean => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Confirms the code: the number that waited becomes the account's verified
 * number, and whoever confirmed it is who its WhatsApp answers decide as. A
 * code is tried at most five times and confirms once; a wrong one, an expired
 * one and none at all read the same to the caller.
 */
@injectable()
export class ConfirmNoticeCodeUseCase {
  constructor(
    @inject(DI_TOKENS.NoticeSettingsRepository)
    private readonly settings: INoticeSettingsRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
    @inject(GetNoticeSettingsUseCase)
    private readonly read: GetNoticeSettingsUseCase,
  ) {}

  async execute(input: {
    accountId: string;
    userId: string;
    code: string;
  }): Promise<AiNoticeSettingsDTO> {
    const { accountId, userId, code } = input;
    const now = new Date();
    const current = await this.settings.find(accountId);
    const state = current?.codeState(now) ?? "none";
    if (state === "locked") throw tooManyAttempts();
    if (!current || state !== "open") throw invalid();

    // Counted before it is compared, so tries sent at once all count.
    const attempts = await this.settings.countCodeAttempt(accountId);
    if (attempts > NOTICE_CODE_MAX_ATTEMPTS) throw tooManyAttempts();

    const codeHash = noticeCodeHash(
      this.cipher,
      accountId,
      current.pendingPhone ?? "",
      code,
    );
    if (!sameHash(codeHash, current.verifyCodeHash ?? "")) {
      this.logger.warn(
        { accountId, userId, attempts },
        "notice number: wrong code",
      );
      throw attempts >= NOTICE_CODE_MAX_ATTEMPTS
        ? tooManyAttempts()
        : invalid();
    }
    const confirmed = await this.settings.confirmPhone(accountId, {
      codeHash,
      userId,
      now,
    });
    if (!confirmed) throw invalid();
    this.logger.info({ accountId, userId }, "notice number verified");
    return this.read.execute(accountId);
  }
}
