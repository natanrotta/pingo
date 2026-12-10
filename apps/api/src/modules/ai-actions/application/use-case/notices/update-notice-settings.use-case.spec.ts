import {
  ACCOUNT,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("UpdateNoticeSettingsUseCase", () => {
  it("saves the switches, the message and the answers", async () => {
    const { update, settings } = await setupNotices();
    const view = await update.execute(ACCOUNT, {
      handoffsOn: false,
      body: "{contexto}\n{sim} ou {nao}",
      yesWord: "APROVO",
    });
    expect(view).toMatchObject({
      approvalsOn: true,
      handoffsOn: false,
      body: "{contexto}\n{sim} ou {nao}",
      bodyIsDefault: false,
      yesWord: "APROVO",
      noWord: "NÃO",
    });
    expect((await settings.find(ACCOUNT))?.yesWord).toBe("APROVO");
  });

  it("stores the default as none, so it follows the language", async () => {
    const { update, settings, builder } = await setupNotices();
    await update.execute(ACCOUNT, { body: "{contexto} {sim} {nao}" });
    const view = await update.execute(ACCOUNT, {
      body: builder.defaults("pt-BR").body,
      yesWord: "SIM",
    });
    expect(view.bodyIsDefault).toBe(true);
    expect(await settings.find(ACCOUNT)).toMatchObject({
      body: null,
      yesWord: null,
    });
  });

  it("null goes back to the default", async () => {
    const { update } = await setupNotices();
    await update.execute(ACCOUNT, { body: "{contexto} {sim} {nao}" });
    expect(await update.execute(ACCOUNT, { body: null })).toMatchObject({
      bodyIsDefault: true,
    });
  });

  it("refuses a message without what the person needs to answer", async () => {
    const { update, settings } = await setupNotices();
    await expect(
      update.execute(ACCOUNT, { body: "Aprova? {sim} {telefone}" }),
    ).rejects.toMatchObject({
      code: ErrorCodes.AI_NOTICE_BODY_INVALID,
      details: {
        problems: [
          { issue: "missing_variable", variables: ["contexto", "nao"] },
          { issue: "unknown_variable", variables: ["telefone"] },
        ],
      },
    });
    expect(await settings.find(ACCOUNT)).toBeNull();
  });

  it("checks the new word against the one that stays", async () => {
    const { update } = await setupNotices();
    await update.execute(ACCOUNT, { yesWord: "OK" });
    await expect(
      update.execute(ACCOUNT, { noWord: "ok" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_NOTICE_WORDS_INVALID });
    await expect(
      update.execute(ACCOUNT, { yesWord: "PODE SIM" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_NOTICE_WORDS_INVALID });
    // The default no is NÃO: a yes that reads the same is refused.
    await expect(
      update.execute(ACCOUNT, { yesWord: "NAO" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_NOTICE_WORDS_INVALID });
  });
});
