import { inject, injectable } from "tsyringe";
import type { AiActionStatus, AiNoticeType } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ActionNoticeJob } from "@modules/ai-actions/application/service/action-notice.service";
import { NoticeMessageBuilder } from "@modules/ai-actions/application/service/notice-message.builder";
import type { INoticeChannel } from "@modules/ai-actions/domain/provider/notice-channel.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import { AppError } from "@shared/error";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** A notice nobody read within this is dropped: the dashboard has it. */
export const NOTICE_TTL_MS = 60 * 60_000;

/** The states an action must still be in for its notice to make sense. */
const STILL: Record<AiNoticeType, readonly AiActionStatus[]> = {
  approval: ["pending"],
  handoff: ["handoff_open"],
  failure: ["failed", "unconfirmed"],
};

export type ActionNoticeOutcome = "sent" | "failed" | "skipped";

/**
 * The WhatsApp notice of one action, from the notifier to the user's verified
 * number, when that kind of notice is on (D32): a failure is always told to
 * who approved it there, who was answered before it ran. What becomes of it is a line
 * in the action's history (`notice_sent`, `notice_failed`) and nothing else:
 * the action is unchanged, and a failed notice is not tried again, since the
 * dashboard already shows the request. The number is never logged.
 */
@injectable()
export class SendActionNoticeUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.NoticeSettingsRepository)
    private readonly settings: INoticeSettingsRepository,
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devices: IDevicesRepository,
    @inject(DI_TOKENS.NoticeChannel)
    private readonly channel: INoticeChannel,
    @inject(NoticeMessageBuilder)
    private readonly builder: NoticeMessageBuilder,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(
    { accountId, actionId, type }: ActionNoticeJob,
    now = new Date(),
  ): Promise<ActionNoticeOutcome> {
    const [action, settings] = await Promise.all([
      this.actions.findById(accountId, actionId),
      this.settings.find(accountId),
    ]);
    // Decided, taken or gone meanwhile: there is nothing left to tell.
    if (!action || !STILL[type].includes(action.status)) return "skipped";
    if (!settings?.phone) return "skipped";
    const isAnswered = type === "failure" && action.decidedVia === "whatsapp";
    if (!isAnswered && !settings.wants(type)) return "skipped";
    const text = action.status === "unconfirmed" ? "unconfirmed" : type;

    const failed = async (reason: string): Promise<ActionNoticeOutcome> => {
      await this.actions.addEvent(accountId, actionId, "notice_failed", {
        notice: type,
        reason,
      });
      this.logger.warn(
        { accountId, actionId, type, reason },
        "ai action notice not sent",
      );
      return "failed";
    };

    const notifier = await this.devices.findNotifier(accountId);
    if (!notifier) return failed("no_notifier");
    if (!notifier.isConnected) return failed("notifier_offline");

    const language = await this.channel.languageOf(accountId);
    const body = this.builder.compose(
      text,
      {
        agentName: action.agentName,
        actionId: action.id,
        kind: action.kind,
        title: action.title,
        summary: action.summary,
        targetLabel: action.targetLabel,
        reason: action.reason,
        error: action.error,
        code: action.code,
      },
      settings,
      language,
    );
    let messageId: string;
    try {
      ({ messageId } = await this.channel.send({
        accountId,
        deviceId: notifier.id,
        phone: settings.phone,
        text: body,
        key: `ai-notice:${actionId}:${text}`,
        expiresAt: new Date(now.getTime() + NOTICE_TTL_MS),
      }));
    } catch (error) {
      return failed(error instanceof AppError ? error.code : "send_failed");
    }
    if (type === "approval") {
      await this.actions.setNoticeMessage(accountId, actionId, messageId);
    }
    await this.actions.addEvent(accountId, actionId, "notice_sent", {
      notice: type,
    });
    return "sent";
  }
}
