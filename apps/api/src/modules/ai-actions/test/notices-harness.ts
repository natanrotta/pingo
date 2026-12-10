import { vi } from "vitest";
import type { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import { DecideAiActionUseCase } from "@modules/ai-actions/application/use-case/actions";
import {
  ConfirmNoticeCodeUseCase,
  ConnectNotifierUseCase,
  DisconnectNotifierUseCase,
  GetNoticeSettingsUseCase,
  GetNotifierQrUseCase,
  HandleNoticeRepliesUseCase,
  PreviewNoticeUseCase,
  SendActionNoticeUseCase,
  SendNoticeCodeUseCase,
  UpdateNoticeSettingsUseCase,
} from "@modules/ai-actions/application/use-case/notices";
import { FakeWhatsAppGateway } from "@modules/devices/test/fake-whatsapp.gateway";
import { InMemoryDevicesRepository } from "@modules/devices/test/in-memory-devices.repository";
import { i18n } from "@shared/i18n";
import {
  fakeContentCipher,
  mockLoggerProvider,
  mockStorageProvider,
} from "@test/mocks";
import { ACCOUNT, agentCall, setupActions } from "./actions-harness";
import { makeAgent } from "./agent.factory";
import { InMemoryNoticeSettingsRepository } from "./in-memory-notice-settings.repository";

export { ACCOUNT };
export const USER = "user-1";
/** The user's own WhatsApp. */
export const PHONE = "5511999990000";
export const NOTIFIER_NUMBER = "5511888880000";
export const VERIFIED_AT = new Date("2026-12-01T12:00:00Z");

const i18nReady = (): Promise<void> =>
  new Promise((resolve) => {
    if (i18n.isInitialized) resolve();
    else i18n.on("initialized", () => resolve());
  });

/**
 * Avisos e aprovação pelo WhatsApp over the in-memory actions: the settings,
 * the devices (with the notifier), a connector stand-in and every use case of
 * the notices, in pt-BR.
 */
export const setupNotices = async () => {
  await i18nReady();
  const base = setupActions();
  const settings = new InMemoryNoticeSettingsRepository();
  const devices = new InMemoryDevicesRepository();
  const gateway = new FakeWhatsAppGateway();
  const cipher = fakeContentCipher();
  const logger = mockLoggerProvider();
  const storage = mockStorageProvider();
  const runApproved = vi.fn(async () => ({ ok: true }) as unknown);
  const decide = new DecideAiActionUseCase(
    base.actions,
    base.work,
    { runApproved },
    logger,
    {
      notify: vi.fn(async () => undefined),
    } as unknown as ActionDecidedNotifier,
    base.notices,
    base.agents,
  );
  const read = new GetNoticeSettingsUseCase(
    settings,
    devices,
    base.channel,
    base.builder,
  );

  /** A paired, connected notifier. */
  const pairNotifier = async (): Promise<string> => {
    const notifier = await devices.ensureNotifier(ACCOUNT);
    devices.patchNotifier(ACCOUNT, {
      status: "CONNECTED",
      identifier: NOTIFIER_NUMBER,
      lastConnectedAt: VERIFIED_AT,
    });
    return notifier.id;
  };
  /** The user's number, verified by `USER`. */
  const verifyPhone = (): void =>
    settings.seed(ACCOUNT, {
      phone: PHONE,
      phoneVerifiedAt: VERIFIED_AT,
      userId: USER,
    });
  /** An agent asks to lose a deal, which waits for the user. */
  const ask = async (title = "Marcar Odonto Prime como perdido") => {
    const { actionId } = await base.run.execute(
      agentCall({
        agent: makeAgent({ policy: { lose_deal: "approval" } }),
        kind: "lose_deal",
        args: { deal_id: `deal-${title}` },
        reason: "Fechou com outro fornecedor",
        describe: async () => ({ title, dealId: `deal-${title}` }),
      }),
    );
    const action = await base.actions.findById(ACCOUNT, actionId);
    return action!;
  };
  const eventsOf = (actionId: string): string[] =>
    (base.actions.events.get(actionId) ?? []).map(({ type }) => type);

  return {
    ...base,
    settings,
    devices,
    gateway,
    cipher,
    logger,
    storage,
    runApproved,
    decide,
    read,
    pairNotifier,
    verifyPhone,
    ask,
    eventsOf,
    update: new UpdateNoticeSettingsUseCase(
      settings,
      devices,
      base.channel,
      base.builder,
    ),
    preview: new PreviewNoticeUseCase(settings, base.channel, base.builder),
    connect: new ConnectNotifierUseCase(devices, gateway, logger, read),
    qr: new GetNotifierQrUseCase(devices, gateway),
    disconnect: new DisconnectNotifierUseCase(
      devices,
      settings,
      gateway,
      storage,
      logger,
      read,
    ),
    sendCode: new SendNoticeCodeUseCase(
      settings,
      devices,
      base.channel,
      base.builder,
      cipher,
      logger,
    ),
    confirmCode: new ConfirmNoticeCodeUseCase(settings, cipher, logger, read),
    sendNotice: new SendActionNoticeUseCase(
      base.actions,
      settings,
      devices,
      base.channel,
      base.builder,
      logger,
    ),
    replies: new HandleNoticeRepliesUseCase(
      settings,
      base.actions,
      base.channel,
      base.builder,
      decide,
      logger,
    ),
  };
};

/** The code inside the message the notifier sent. */
export const codeIn = (text: string): string => /\d{6}/.exec(text)?.[0] ?? "";
