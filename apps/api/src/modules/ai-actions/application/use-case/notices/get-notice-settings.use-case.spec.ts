import {
  ACCOUNT,
  NOTIFIER_NUMBER,
  PHONE,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";

describe("GetNoticeSettingsUseCase", () => {
  it("an account that never saved reads the defaults of its language", async () => {
    const { read, builder } = await setupNotices();
    const defaults = builder.defaults("pt-BR");
    expect(await read.execute(ACCOUNT)).toEqual({
      notifier: null,
      phone: null,
      phoneVerifiedAt: null,
      pendingPhone: null,
      codeExpiresAt: null,
      approvalsOn: true,
      handoffsOn: true,
      body: defaults.body,
      defaultBody: defaults.body,
      bodyIsDefault: true,
      yesWord: "SIM",
      noWord: "NÃO",
      defaultYesWord: "SIM",
      defaultNoWord: "NÃO",
    });
  });

  it("shows the notifier and the number, never the code's hash or who verified", async () => {
    const { read, settings, pairNotifier, verifyPhone } = await setupNotices();
    await pairNotifier();
    verifyPhone();
    settings.seed(ACCOUNT, {
      pendingPhone: "5511777770000",
      verifyCodeHash: "hash:secret",
      verifyExpiresAt: new Date(Date.now() + 60_000),
      body: "{contexto} {sim} {nao}",
    });

    const view = await read.execute(ACCOUNT);
    expect(view).toMatchObject({
      notifier: { status: "CONNECTED", number: NOTIFIER_NUMBER },
      phone: PHONE,
      pendingPhone: "5511777770000",
      body: "{contexto} {sim} {nao}",
      bodyIsDefault: false,
    });
    expect(JSON.stringify(view)).not.toContain("hash:secret");
    expect(JSON.stringify(view)).not.toContain("user-1");
    expect(JSON.stringify(view)).not.toContain("notifier-account-1");
  });

  it("a code that expired waits no more", async () => {
    const { read, settings } = await setupNotices();
    settings.seed(ACCOUNT, {
      pendingPhone: PHONE,
      verifyCodeHash: "hash",
      verifyExpiresAt: new Date(Date.now() - 1),
    });
    expect(await read.execute(ACCOUNT)).toMatchObject({
      pendingPhone: null,
      codeExpiresAt: null,
    });
  });

  it("reads only its own account", async () => {
    const { read, pairNotifier, verifyPhone } = await setupNotices();
    await pairNotifier();
    verifyPhone();
    expect(await read.execute("other")).toMatchObject({
      notifier: null,
      phone: null,
    });
  });
});
