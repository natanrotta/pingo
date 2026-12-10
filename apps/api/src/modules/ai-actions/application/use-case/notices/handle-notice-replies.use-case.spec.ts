import {
  ACCOUNT,
  PHONE,
  USER,
  VERIFIED_AT,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";

const ready = async () => {
  const world = await setupNotices();
  const deviceId = await world.pairNotifier();
  world.verifyPhone();
  const read = () => world.replies.execute({ accountId: ACCOUNT, deviceId });
  const statusOf = async (id: string) =>
    (await world.actions.findById(ACCOUNT, id))?.status;
  return { ...world, deviceId, read, statusOf };
};

describe("HandleNoticeRepliesUseCase", () => {
  it("SIM from the verified number approves the only request that waits, as its user, by WhatsApp", async () => {
    const { ask, channel, read, statusOf, runApproved, actions } =
      await ready();
    const action = await ask();
    channel.receive({ phone: PHONE, text: "sim" });

    expect(await read()).toBe(false);

    expect(await statusOf(action.id)).toBe("approved");
    expect(runApproved).toHaveBeenCalledOnce();
    expect(actions.rows[0]).toMatchObject({
      decidedVia: "whatsapp",
      decidedBy: { id: USER },
    });
    expect(actions.events.get(action.id)).toContainEqual(
      expect.objectContaining({
        type: "decided",
        detail: { decision: "approved", via: "whatsapp" },
      }),
    );
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]).toMatchObject({
      phone: PHONE,
      text: `Aprovado: ${action.title}`,
      key: "ai-notice-reply:inbound-1",
    });
  });

  it("NÃO refuses, and nothing runs", async () => {
    const { ask, channel, read, statusOf, runApproved } = await ready();
    const action = await ask();
    channel.receive({ phone: PHONE, text: "Não." });
    await read();
    expect(await statusOf(action.id)).toBe("refused");
    expect(runApproved).not.toHaveBeenCalled();
    expect(channel.texts).toEqual([`Recusado: ${action.title}`]);
  });

  it("ignores every other number, in silence", async () => {
    const { ask, channel, read, statusOf, logger } = await ready();
    const action = await ask();
    channel.receive({ phone: "5511777770000", text: "SIM" });
    channel.receive({ phone: null, text: "SIM" });
    await read();
    expect(await statusOf(action.id)).toBe("pending");
    expect(channel.sent).toEqual([]);
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(
      "5511777770000",
    );
  });

  it("ignores what the number wrote before it was verified", async () => {
    const { ask, channel, read, statusOf } = await ready();
    const action = await ask();
    channel.receive({
      phone: PHONE,
      text: "SIM",
      at: new Date(VERIFIED_AT.getTime() - 1000),
    });
    await read();
    expect(await statusOf(action.id)).toBe("pending");
  });

  it("decides nothing without a verified number", async () => {
    const world = await setupNotices();
    const deviceId = await world.pairNotifier();
    const action = await world.ask();
    world.channel.receive({ phone: PHONE, text: "SIM" });
    await world.replies.execute({ accountId: ACCOUNT, deviceId });
    expect((await world.actions.findById(ACCOUNT, action.id))?.status).toBe(
      "pending",
    );
    expect(world.channel.sent).toEqual([]);
  });

  it("anything that is not the word decides nothing and gets no answer", async () => {
    const { ask, channel, read, statusOf } = await ready();
    const action = await ask();
    channel.receive({ phone: PHONE, text: "sim, pode mandar" });
    channel.receive({ phone: PHONE, text: "oi" });
    await read();
    expect(await statusOf(action.id)).toBe("pending");
    expect(channel.sent).toEqual([]);
  });

  it("with several waiting, asks which, and decides none", async () => {
    const { ask, channel, read, statusOf } = await ready();
    const one = await ask("Perder Um");
    const two = await ask("Perder Dois");
    channel.receive({ phone: PHONE, text: "SIM" });
    await read();

    expect(await statusOf(one.id)).toBe("pending");
    expect(await statusOf(two.id)).toBe("pending");
    expect(channel.texts[0]).toContain("Há 2 pedidos aguardando");
    expect(channel.texts[0]).toContain(
      `SIM ${one.code} ou NÃO ${one.code}: Perder Um`,
    );
    expect(channel.texts[0]).toContain(`SIM ${two.code}`);
  });

  it("the code names the request", async () => {
    const { ask, channel, read, statusOf } = await ready();
    const one = await ask("Perder Um");
    const two = await ask("Perder Dois");
    channel.receive({ phone: PHONE, text: `não ${two.code.toLowerCase()}` });
    await read();
    expect(await statusOf(one.id)).toBe("pending");
    expect(await statusOf(two.id)).toBe("refused");
  });

  it("an answer that quotes a notice decides that request", async () => {
    const { ask, channel, read, statusOf, sendNotice } = await ready();
    const one = await ask("Perder Um");
    const two = await ask("Perder Dois");
    await sendNotice.execute({
      accountId: ACCOUNT,
      actionId: one.id,
      type: "approval",
    });
    channel.receive({
      phone: PHONE,
      text: "SIM",
      quotedMessageId: "notice-message-1",
    });
    await read();
    expect(await statusOf(one.id)).toBe("approved");
    expect(await statusOf(two.id)).toBe("pending");
  });

  it("says so when the request was already decided in the dashboard", async () => {
    const { ask, channel, read, decide, sendNotice, runApproved } =
      await ready();
    const action = await ask();
    await sendNotice.execute({
      accountId: ACCOUNT,
      actionId: action.id,
      type: "approval",
    });
    await decide.execute({
      accountId: ACCOUNT,
      userId: USER,
      actionId: action.id,
      decision: "refused",
    });
    channel.receive({
      phone: PHONE,
      text: "SIM",
      quotedMessageId: "notice-message-1",
    });
    await read();
    expect(runApproved).not.toHaveBeenCalled();
    expect(channel.texts.at(-1)).toBe(
      `Esse pedido já foi decidido no painel: ${action.title}`,
    );
  });

  it("answers when nothing waits, or when no request has the code", async () => {
    const { ask, channel, read } = await ready();
    channel.receive({ phone: PHONE, text: "SIM" });
    await read();
    expect(channel.texts.at(-1)).toBe(
      "Não há pedido aguardando a sua resposta.",
    );

    await ask();
    channel.receive({ phone: PHONE, text: "SIM ZZZZ" });
    await read();
    expect(channel.texts.at(-1)).toBe(
      "Não achei um pedido aguardando com o código ZZZZ.",
    );
  });

  it("tells that the action failed after the yes", async () => {
    const { ask, channel, read, statusOf, runApproved } = await ready();
    const action = await ask();
    runApproved.mockRejectedValue(new Error("the deal is gone"));
    channel.receive({ phone: PHONE, text: "SIM" });
    await read();
    expect(await statusOf(action.id)).toBe("failed");
    expect(channel.texts).toEqual([
      `Aprovado, mas a ação falhou: ${action.title}`,
    ]);
  });

  it("reads each answer once: a second read takes nothing twice", async () => {
    const { ask, channel, read, statusOf, settings, runApproved } =
      await ready();
    const action = await ask();
    channel.receive({ phone: PHONE, text: "SIM" });
    await read();
    expect(await read()).toBe(false);
    expect(runApproved).toHaveBeenCalledOnce();
    expect(channel.sent).toHaveLength(1);
    expect((await settings.find(ACCOUNT))?.replyCursor).toBe(1);
    expect(await statusOf(action.id)).toBe("approved");
  });

  it("leaves the page to whoever moved the position first", async () => {
    const { ask, channel, read, statusOf, settings } = await ready();
    const action = await ask();
    channel.receive({ phone: PHONE, text: "SIM" });
    const move = settings.moveReplyCursor.bind(settings);
    settings.moveReplyCursor = async (accountId, _from, to) => {
      // Another process read the same page in between.
      await move(accountId, 0, to);
      return false;
    };
    expect(await read()).toBe(true);
    expect(await statusOf(action.id)).toBe("pending");
  });

  it("a page that is full asks for the next", async () => {
    const { channel, read } = await ready();
    for (let index = 0; index < 51; index++) {
      channel.receive({ phone: "5511777770000", text: "oi" });
    }
    expect(await read()).toBe(true);
    expect(await read()).toBe(false);
  });
});
