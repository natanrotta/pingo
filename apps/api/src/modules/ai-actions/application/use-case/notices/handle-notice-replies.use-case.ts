import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { NoticeMessageBuilder } from "@modules/ai-actions/application/service/notice-message.builder";
import { DecideAiActionUseCase } from "@modules/ai-actions/application/use-case/actions/decide-ai-action.use-case";
import type { AiAction } from "@modules/ai-actions/domain/entity/ai-action.entity";
import type { NoticeSettings } from "@modules/ai-actions/domain/entity/notice-settings.entity";
import type {
  INoticeChannel,
  NoticeInbound,
} from "@modules/ai-actions/domain/provider/notice-channel.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import {
  type NoticeReply,
  parseNoticeReply,
} from "@modules/ai-actions/domain/value-object/notice-reply";
import { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { NOTICE_TTL_MS } from "./send-action-notice.use-case";

const PAGE = 50;
/** The requests a "which one?" answer lists. */
const LISTED = 5;

/** The request an answer decides, or what to tell who answered instead. */
type Target = { action: AiAction } | { text: string };

/**
 * Reads what arrived at the account's notifier and takes the decisions in it
 * (D26). Only a text from the verified number counts, written after it was
 * verified, and only when it is the account's word for yes or for no: the
 * notifier answers nobody else, and nothing else. Which request it decides: the one
 * whose code it names, else the one whose notice it quotes, else the only one
 * that waits; with several waiting and none named, Pingo asks which. The
 * decision is `DecideAiActionUseCase`'s, as in the dashboard, by WhatsApp.
 *
 * The position in the log moves before the answers are handled: after a crash
 * an answer is lost (the request still waits, and the user answers again)
 * rather than taken twice.
 */
@injectable()
export class HandleNoticeRepliesUseCase {
  constructor(
    @inject(DI_TOKENS.NoticeSettingsRepository)
    private readonly settings: INoticeSettingsRepository,
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.NoticeChannel)
    private readonly channel: INoticeChannel,
    @inject(NoticeMessageBuilder)
    private readonly builder: NoticeMessageBuilder,
    @inject(DecideAiActionUseCase)
    private readonly decide: Pick<DecideAiActionUseCase, "execute">,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  /** Whether there may be more to read. `deviceId` is the account's notifier,
   *  which the caller read by the account. */
  async execute(input: {
    accountId: string;
    deviceId: string;
  }): Promise<boolean> {
    const { accountId, deviceId } = input;
    // The row keeps the position, so it exists from the first read.
    const settings =
      (await this.settings.find(accountId)) ??
      (await this.settings.savePreferences(accountId, {}));
    const page = await this.channel.readInbound({
      accountId,
      deviceId,
      cursor: settings.replyCursor,
      limit: PAGE,
    });
    if (page.cursor === settings.replyCursor) return false;
    const moved = await this.settings.moveReplyCursor(
      accountId,
      settings.replyCursor,
      page.cursor,
    );
    // Another process read them.
    if (!moved) return true;

    const language = await this.channel.languageOf(accountId);
    for (const message of page.messages) {
      try {
        await this.handle(deviceId, settings, language, message);
      } catch (error) {
        this.logger.error(
          { err: error, accountId, messageId: message.messageId },
          "notice reply not handled",
        );
      }
    }
    return page.hasMore;
  }

  private async handle(
    deviceId: string,
    settings: NoticeSettings,
    language: string,
    message: NoticeInbound,
  ): Promise<void> {
    const { accountId, phone, userId, phoneVerifiedAt } = settings;
    if (!phone || !userId || !phoneVerifiedAt) return;
    if (message.phone !== phone || message.at < phoneVerifiedAt) {
      this.logger.info(
        { accountId, messageId: message.messageId },
        "notice reply ignored: not from the verified number",
      );
      return;
    }
    const words = this.builder.words(settings, language);
    const reply = parseNoticeReply(message.text, words);
    if (!reply) return;

    const say = (key: string, params?: Record<string, unknown>) =>
      this.answer(
        { accountId, deviceId, phone, messageId: message.messageId },
        this.builder.reply(key, language, params),
      );

    const target = await this.targetOf(
      accountId,
      reply,
      message,
      words,
      language,
    );
    if (!("action" in target)) {
      await this.answer(
        { accountId, deviceId, phone, messageId: message.messageId },
        target.text,
      );
      return;
    }
    const { action } = target;
    try {
      const decided = await this.decide.execute({
        accountId,
        userId,
        actionId: action.id,
        decision: reply.decision,
        via: "whatsapp",
      });
      // Of one that fails, once it runs, a notice tells.
      await say(decided.status === "refused" ? "refused" : "approved", {
        title: action.title,
      });
    } catch (error) {
      const code = error instanceof AppError ? error.code : null;
      if (
        code === ErrorCodes.AI_ACTION_NOT_PENDING ||
        code === ErrorCodes.AI_ACTION_EXPIRED
      ) {
        await say(
          code === ErrorCodes.AI_ACTION_EXPIRED ? "expired" : "alreadyDecided",
          { title: action.title },
        );
        return;
      }
      this.logger.error(
        { err: error, accountId, actionId: action.id },
        "notice reply: decision failed",
      );
      await say("failed", { link: this.builder.link("approval") });
    }
  }

  private async targetOf(
    accountId: string,
    reply: NoticeReply,
    message: NoticeInbound,
    words: { yes: string; no: string },
    language: string,
  ): Promise<Target> {
    const say = (key: string, params?: Record<string, unknown>): Target => ({
      text: this.builder.reply(key, language, params),
    });
    if (!reply.code && message.quotedMessageId) {
      const quoted = await this.actions.findByNoticeMessage(
        accountId,
        message.quotedMessageId,
      );
      if (quoted) {
        if (quoted.status === "pending") return { action: quoted };
        return say(quoted.status === "expired" ? "expired" : "alreadyDecided", {
          title: quoted.title,
        });
      }
    }
    const { items: waiting } = await this.actions.list(accountId, {
      open: true,
      statuses: ["pending"],
      limit: PAGE,
    });
    if (reply.code) {
      const named = waiting.filter((action) => action.code === reply.code);
      if (named.length === 1) return { action: named[0]! };
      if (named.length === 0) {
        const { items: expired } = await this.actions.list(accountId, {
          open: false,
          statuses: ["expired"],
          limit: PAGE,
        });
        const late = expired.find((action) => action.code === reply.code);
        return late
          ? say("expired", { title: late.title })
          : say("notFound", { code: reply.code });
      }
    }
    if (waiting.length === 0) return say("nonePending");
    if (waiting.length === 1 && !reply.code) return { action: waiting[0]! };
    // Several wait and none was named (or two share the code named).
    return {
      text: this.builder.which(
        waiting.slice(0, LISTED).map(({ code, title }) => ({ code, title })),
        waiting.length,
        words,
        language,
      ),
    };
  }

  private async answer(
    to: {
      accountId: string;
      deviceId: string;
      phone: string;
      messageId: string;
    },
    text: string,
  ): Promise<void> {
    try {
      await this.channel.send({
        accountId: to.accountId,
        deviceId: to.deviceId,
        phone: to.phone,
        text,
        key: `ai-notice-reply:${to.messageId}`,
        expiresAt: new Date(Date.now() + NOTICE_TTL_MS),
      });
    } catch (error) {
      this.logger.warn(
        {
          accountId: to.accountId,
          error: error instanceof AppError ? error.code : "send_failed",
        },
        "notice reply: confirmation not sent",
      );
    }
  }
}
