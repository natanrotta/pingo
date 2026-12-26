import { agentHandoff } from "@modules/ai-actions/test/actions-harness";
import {
  ACCOUNT,
  PHONE,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";
import { ErrorCodes } from "@shared/error/error-codes";
import { NOTICE_TTL_MS } from "./send-action-notice.use-case";

const NOW = new Date("2026-12-08T12:00:00Z");

const ready = async () => {
  const world = await setupNotices();
  const notifierId = await world.pairNotifier();
  world.verifyPhone();
  return { ...world, notifierId };
};

describe("SendActionNoticeUseCase", () => {
  it("sends the approval to the verified number and writes it in the history", async () => {
    const { sendNotice, ask, channel, eventsOf, actions, notifierId } =
      await ready();
    const action = await ask();

    const outcome = await sendNotice.execute(
      { accountId: ACCOUNT, actionId: action.id, type: "approval" },
      NOW,
    );

    expect(outcome).toBe("sent");
    expect(channel.sent).toEqual([
      {
        accountId: ACCOUNT,
        deviceId: notifierId,
        phone: PHONE,
        text: expect.stringContaining("*Marcar Odonto Prime como perdido*"),
        key: `ai-notice:${action.id}:approval`,
        expiresAt: new Date(NOW.getTime() + NOTICE_TTL_MS),
      },
    ]);
    expect(channel.texts[0]).toContain("Fechou com outro fornecedor");
    expect(channel.texts[0]).toContain(
      `_Pedido ${action.code} · vale por 72 horas_`,
    );
    expect(eventsOf(action.id)).toContain("notice_sent");
    // An answer that quotes the notice finds its request.
    expect(
      (await actions.findByNoticeMessage(ACCOUNT, "notice-message-1"))?.id,
    ).toBe(action.id);
  });

  it("writes the failure in the history, and never the number in the log", async () => {
    const { sendNotice, ask, channel, eventsOf, actions, logger } =
      await ready();
    const action = await ask();
    channel.failure = Object.assign(new Error("gone"), {
      code: ErrorCodes.NUMBER_NOT_ON_WHATSAPP,
    });

    const outcome = await sendNotice.execute({
      accountId: ACCOUNT,
      actionId: action.id,
      type: "approval",
    });

    expect(outcome).toBe("failed");
    expect(eventsOf(action.id)).toContain("notice_failed");
    expect(eventsOf(action.id)).not.toContain("notice_sent");
    expect(actions.events.get(action.id)?.at(-1)?.detail).toMatchObject({
      notice: "approval",
    });
    // The request still waits: the dashboard is the source.
    expect((await actions.findById(ACCOUNT, action.id))?.status).toBe(
      "pending",
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(PHONE);
  });

  it("fails without a notifier, and with one that is offline", async () => {
    const world = await setupNotices();
    world.verifyPhone();
    const action = await world.ask();
    const job = {
      accountId: ACCOUNT,
      actionId: action.id,
      type: "approval" as const,
    };

    expect(await world.sendNotice.execute(job)).toBe("failed");
    expect(world.actions.events.get(action.id)?.at(-1)).toMatchObject({
      type: "notice_failed",
      detail: { notice: "approval", reason: "no_notifier" },
    });

    await world.devices.ensureNotifier(ACCOUNT);
    expect(await world.sendNotice.execute(job)).toBe("failed");
    expect(world.actions.events.get(action.id)?.at(-1)).toMatchObject({
      detail: { reason: "notifier_offline" },
    });
    expect(world.channel.sent).toEqual([]);
  });

  it("sends nothing, and writes nothing, with the switch off", async () => {
    const { sendNotice, ask, channel, eventsOf, settings } = await ready();
    settings.seed(ACCOUNT, { approvalsOn: false });
    const action = await ask();

    expect(
      await sendNotice.execute({
        accountId: ACCOUNT,
        actionId: action.id,
        type: "approval",
      }),
    ).toBe("skipped");
    expect(channel.sent).toEqual([]);
    expect(eventsOf(action.id)).not.toContain("notice_failed");
  });

  it("sends nothing without a verified number", async () => {
    const world = await setupNotices();
    await world.pairNotifier();
    const action = await world.ask();
    expect(
      await world.sendNotice.execute({
        accountId: ACCOUNT,
        actionId: action.id,
        type: "approval",
      }),
    ).toBe("skipped");
    expect(world.channel.sent).toEqual([]);
  });

  it("the handoff has its own switch", async () => {
    const { sendNotice, handoff, channel, settings } = await ready();
    const opened = await handoff.execute(agentHandoff());
    const job = {
      accountId: ACCOUNT,
      actionId: opened.actionId,
      type: "handoff" as const,
    };

    settings.seed(ACCOUNT, { handoffsOn: false });
    expect(await sendNotice.execute(job)).toBe("skipped");

    settings.seed(ACCOUNT, { handoffsOn: true, approvalsOn: false });
    expect(await sendNotice.execute(job)).toBe("sent");
    expect(channel.texts[0]).toContain("passou um atendimento para você");
    expect(channel.texts[0]).toContain("Pediu um humano");
  });

  it("tells who said yes by WhatsApp that it failed, even with those notices off", async () => {
    const { sendNotice, ask, decide, execute, runApproved, channel, settings } =
      await ready();
    settings.seed(ACCOUNT, { approvalsOn: false });
    runApproved.mockRejectedValue(new Error("the deal is gone"));
    const fail = async (title: string, via: "dashboard" | "whatsapp") => {
      const { id } = await ask(title);
      await decide.execute({
        accountId: ACCOUNT,
        userId: "user-1",
        actionId: id,
        decision: "approved",
        via,
      });
      await execute.execute({ accountId: ACCOUNT, id });
      return sendNotice.execute({
        accountId: ACCOUNT,
        actionId: id,
        type: "failure",
      });
    };

    expect(await fail("Perder Um", "dashboard")).toBe("skipped");
    expect(await fail("Perder Dois", "whatsapp")).toBe("sent");
    expect(channel.texts).toEqual([
      expect.stringContaining("the deal is gone"),
    ]);
  });

  it("says that nobody knows whether one that stopped midway was done", async () => {
    const { sendNotice, ask, channel, actions } = await ready();
    const { id } = await ask();
    actions.rows[0]!.status = "unconfirmed";
    expect(
      await sendNotice.execute({
        accountId: ACCOUNT,
        actionId: id,
        type: "failure",
      }),
    ).toBe("sent");
    expect(channel.texts[0]).toContain("foi interrompida no meio");
    // Answered in Pendentes, where the link goes.
    expect(channel.texts[0]).toContain(`/ai-actions?action=${id}`);
    expect(channel.sent[0]?.key).toBe(`ai-notice:${id}:unconfirmed`);
  });

  it("says nothing of a request that was decided meanwhile, or of another account", async () => {
    const { sendNotice, ask, decide, channel } = await ready();
    const action = await ask();
    const job = {
      accountId: ACCOUNT,
      actionId: action.id,
      type: "approval" as const,
    };
    expect(await sendNotice.execute({ ...job, accountId: "other" })).toBe(
      "skipped",
    );
    await decide.execute({
      accountId: ACCOUNT,
      userId: "user-1",
      actionId: action.id,
      decision: "refused",
    });
    expect(await sendNotice.execute(job)).toBe("skipped");
    expect(channel.sent).toEqual([]);
  });
});
