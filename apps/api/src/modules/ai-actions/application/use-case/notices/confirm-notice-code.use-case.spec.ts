import {
  ACCOUNT,
  PHONE,
  USER,
  codeIn,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";
import { ErrorCodes } from "@shared/error/error-codes";

const who = { accountId: ACCOUNT, userId: USER };
const INVALID = { code: ErrorCodes.AI_NOTICE_CODE_INVALID };
const ATTEMPTS = { code: ErrorCodes.AI_NOTICE_CODE_ATTEMPTS };

const waiting = async () => {
  const world = await setupNotices();
  await world.pairNotifier();
  await world.sendCode.execute({ ...who, phone: PHONE });
  const code = codeIn(world.channel.texts[0]!);
  const wrong = code === "000000" ? "111111" : "000000";
  return { ...world, code, wrong };
};

describe("ConfirmNoticeCodeUseCase", () => {
  it("the right code verifies the number, for who typed it", async () => {
    const { confirmCode, settings, code } = await waiting();
    const view = await confirmCode.execute({ ...who, code });

    expect(view).toMatchObject({ phone: PHONE, pendingPhone: null });
    expect(view.phoneVerifiedAt).not.toBeNull();
    expect(await settings.find(ACCOUNT)).toMatchObject({
      phone: PHONE,
      userId: USER,
      pendingPhone: null,
      verifyCodeHash: null,
    });
  });

  it("a code confirms once", async () => {
    const { confirmCode, code } = await waiting();
    await confirmCode.execute({ ...who, code });
    await expect(confirmCode.execute({ ...who, code })).rejects.toMatchObject(
      INVALID,
    );
  });

  it("a wrong code, an expired one and none at all read the same", async () => {
    const { confirmCode, settings, code, wrong, logger } = await waiting();
    await expect(
      confirmCode.execute({ ...who, code: wrong }),
    ).rejects.toMatchObject(INVALID);
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(wrong);

    settings.seed(ACCOUNT, { verifyExpiresAt: new Date(Date.now() - 1) });
    await expect(confirmCode.execute({ ...who, code })).rejects.toMatchObject(
      INVALID,
    );

    const fresh = await setupNotices();
    await expect(
      fresh.confirmCode.execute({ ...who, code: "123456" }),
    ).rejects.toMatchObject(INVALID);
  });

  it("locks after five wrong codes, even for the right one", async () => {
    const { confirmCode, settings, code, wrong } = await waiting();
    for (let attempt = 1; attempt <= 4; attempt++) {
      await expect(
        confirmCode.execute({ ...who, code: wrong }),
      ).rejects.toMatchObject(INVALID);
    }
    await expect(
      confirmCode.execute({ ...who, code: wrong }),
    ).rejects.toMatchObject(ATTEMPTS);
    await expect(confirmCode.execute({ ...who, code })).rejects.toMatchObject(
      ATTEMPTS,
    );
    expect((await settings.find(ACCOUNT))?.phone).toBeNull();
  });

  it("the code of one account confirms nothing in another", async () => {
    const { confirmCode, code } = await waiting();
    await expect(
      confirmCode.execute({ accountId: "other", userId: "user-9", code }),
    ).rejects.toMatchObject(INVALID);
  });
});
