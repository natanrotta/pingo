import {
  ACCOUNT,
  NOTIFIER_NUMBER,
  PHONE,
  USER,
  codeIn,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";
import { ErrorCodes } from "@shared/error/error-codes";

const input = { accountId: ACCOUNT, userId: USER, phone: PHONE };

describe("SendNoticeCodeUseCase", () => {
  it("sends six digits from the notifier and stores only their hash", async () => {
    const { sendCode, channel, settings, pairNotifier, logger } =
      await setupNotices();
    const notifierId = await pairNotifier();

    const view = await sendCode.execute(input);

    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]).toMatchObject({
      accountId: ACCOUNT,
      deviceId: notifierId,
      phone: PHONE,
    });
    const code = codeIn(channel.texts[0]!);
    expect(code).toMatch(/^\d{6}$/);
    const stored = await settings.find(ACCOUNT);
    expect(stored?.verifyCodeHash).toBe(
      `hash:ai-notice-code:${ACCOUNT}:${PHONE}:${code}`,
    );
    expect(stored?.phone).toBeNull();
    expect(view).toMatchObject({ phone: null, pendingPhone: PHONE });
    expect(JSON.stringify(view)).not.toContain(code);
    // Neither the code nor the number is logged.
    const logged = JSON.stringify([
      logger.info.mock.calls,
      logger.warn.mock.calls,
    ]);
    expect(logged).not.toContain(code);
    expect(logged).not.toContain(PHONE);
  });

  it("keeps the number in use until the new one is confirmed", async () => {
    const { sendCode, settings, pairNotifier, verifyPhone } =
      await setupNotices();
    await pairNotifier();
    verifyPhone();
    const view = await sendCode.execute({ ...input, phone: "5511777770000" });
    expect(view).toMatchObject({ phone: PHONE, pendingPhone: "5511777770000" });
    expect((await settings.find(ACCOUNT))?.phone).toBe(PHONE);
  });

  it("stores the number as WhatsApp addresses it", async () => {
    const { sendCode, channel, pairNotifier } = await setupNotices();
    await pairNotifier();
    channel.canonical.set(PHONE, "551199990000");
    expect((await sendCode.execute(input)).pendingPhone).toBe("551199990000");
  });

  it("needs a connected notifier", async () => {
    const { sendCode, channel, devices } = await setupNotices();
    await expect(sendCode.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.AI_NOTIFIER_NOT_CONNECTED,
    });
    await devices.ensureNotifier(ACCOUNT);
    await expect(sendCode.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.AI_NOTIFIER_NOT_CONNECTED,
    });
    expect(channel.sent).toEqual([]);
  });

  it("never verifies the notifier's own number", async () => {
    const { sendCode, channel, settings, pairNotifier } = await setupNotices();
    await pairNotifier();
    await expect(
      sendCode.execute({ ...input, phone: NOTIFIER_NUMBER }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_NOTICE_PHONE_IS_NOTIFIER });
    expect(channel.sent).toEqual([]);

    channel.canonical.set(PHONE, NOTIFIER_NUMBER);
    await expect(sendCode.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.AI_NOTICE_PHONE_IS_NOTIFIER,
    });
    expect(await settings.find(ACCOUNT)).toBeNull();
  });

  it("sends one code a minute", async () => {
    const { sendCode, channel, settings, pairNotifier } = await setupNotices();
    await pairNotifier();
    await sendCode.execute(input);
    await expect(sendCode.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.AI_NOTICE_CODE_TOO_SOON,
    });
    expect(channel.sent).toHaveLength(1);

    settings.seed(ACCOUNT, { verifySentAt: new Date(Date.now() - 61_000) });
    await sendCode.execute(input);
    expect(channel.sent).toHaveLength(2);
    // The new code replaces the one before, and the tries start again.
    const stored = await settings.find(ACCOUNT);
    expect(stored?.verifyCodeHash).toContain(codeIn(channel.texts[1]!));
  });

  it("stores nothing when the number is not on WhatsApp", async () => {
    const { sendCode, channel, settings, pairNotifier } = await setupNotices();
    await pairNotifier();
    channel.failure = Object.assign(new Error("not on WhatsApp"), {
      code: ErrorCodes.NUMBER_NOT_ON_WHATSAPP,
    });
    await expect(sendCode.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.NUMBER_NOT_ON_WHATSAPP,
    });
    expect(await settings.find(ACCOUNT)).toBeNull();
  });
});
