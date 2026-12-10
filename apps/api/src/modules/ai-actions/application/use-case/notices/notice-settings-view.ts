import type { AiNoticeSettingsDTO } from "@pingo/shared-types";
import type { NoticeMessageBuilder } from "@modules/ai-actions/application/service/notice-message.builder";
import type { NoticeSettings } from "@modules/ai-actions/domain/entity/notice-settings.entity";
import type { Device } from "@modules/devices/domain/entity/device.entity";

/** Configurações › Aprovações as the web reads it. The code's hash, who
 *  verified the number and the notifier's id never leave. */
export function toNoticeSettingsDTO(
  settings: NoticeSettings,
  notifier: Device | null,
  builder: NoticeMessageBuilder,
  language: string,
  now: Date,
): AiNoticeSettingsDTO {
  const defaults = builder.defaults(language);
  const waits = settings.codeState(now) === "open";
  return {
    notifier: notifier && {
      status: notifier.status,
      number: notifier.identifier,
      connectedAt: notifier.lastConnectedAt?.toISOString() ?? null,
    },
    phone: settings.phone,
    phoneVerifiedAt: settings.phoneVerifiedAt?.toISOString() ?? null,
    pendingPhone: waits ? settings.pendingPhone : null,
    codeExpiresAt: waits
      ? (settings.verifyExpiresAt?.toISOString() ?? null)
      : null,
    approvalsOn: settings.approvalsOn,
    handoffsOn: settings.handoffsOn,
    body: settings.body ?? defaults.body,
    defaultBody: defaults.body,
    bodyIsDefault: settings.body === null,
    yesWord: settings.yesWord ?? defaults.yes,
    noWord: settings.noWord ?? defaults.no,
    defaultYesWord: defaults.yes,
    defaultNoWord: defaults.no,
  };
}
