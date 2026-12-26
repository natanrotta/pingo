import {
  emailKeyInvalid,
  emailProviderRejected,
  emailProviderUnavailable,
} from "@modules/email-marketing/application/service/email-errors";
import {
  ACCOUNT,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import type { IEmailUnsubscribeLinks } from "@modules/email-marketing/domain/provider/email-unsubscribe-links.interface";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import {
  NEXT_TURN_MS,
  OUTAGE_BACKOFF_MS,
  SENDS_PER_TURN,
  SHORT_WAIT_MS,
  SendAccountEmailsUseCase,
} from "./send-account-emails.use-case";

const HOUR_MS = 3600_000;
const MINUTE_MS = 60_000;

const links: IEmailUnsubscribeLinks = {
  usable: true,
  urlFor: (id) => `https://api.x/api/email/unsubscribe/${id}.sig`,
  verify: () => null,
};

const setup = () => {
  const world = emailCampaignWorld();
  const logger = mockLoggerProvider();
  const sut = new SendAccountEmailsUseCase(
    world.campaigns,
    world.connections,
    world.provider,
    world.audience,
    links,
    logger,
  );
  const skippedCount = () =>
    [...world.campaigns.recipients.values()].filter(
      (r) => r.status === "SKIPPED",
    ).length;
  /** The account's turn at `now`: what it sent, skipped, and when it comes back. */
  const at = async (now: Date, accountId = ACCOUNT) => {
    vi.setSystemTime(now);
    const sentBefore = world.provider.sent.length;
    const skippedBefore = skippedCount();
    const next = await sut.execute(accountId, now);
    return {
      sent: world.provider.sent.length - sentBefore,
      skipped: skippedCount() - skippedBefore,
      next,
    };
  };
  const recipientsOf = (campaignId: string) =>
    [...world.campaigns.recipients.values()].filter(
      (r) => r.campaignId === campaignId,
    );
  const statusOf = (campaignId: string) =>
    world.campaigns.campaigns.get(campaignId)?.status;
  return { ...world, sut, at, logger, recipientsOf, statusOf };
};

describe("SendAccountEmailsUseCase", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends the template as it is, with its own unsubscribe footer, keyed by the recipient", async () => {
    const { at, campaign, audience, provider, recipientsOf, statusOf } =
      setup();
    audience.add(1, { name: "Ana Souza", email: "ana@x.com" });
    const sending = await campaign({ action: "start", name: "Black Friday" });

    expect(await at(NOW)).toEqual({
      sent: 1,
      skipped: 0,
      next: new Date(NOW.getTime() + NEXT_TURN_MS),
    });

    const [recipient] = recipientsOf(sending.id);
    const [{ apiKey, email }] = provider.sent as [(typeof provider.sent)[0]];
    expect(apiKey).toBe("ms_stored_key_9f3a");
    expect(email).toMatchObject({
      to: "ana@x.com",
      subject: "Oi, tudo bem?",
      fromEmail: "contato@cuidda.digital",
      idempotencyKey: recipient!.id,
      tags: { pingo_campaign: sending.id, pingo_recipient: recipient!.id },
    });
    expect(email.html).toMatch(
      /^<p>Oi<\/p><a href="https:\/\/cuidda\.digital">Ir<\/a><div /,
    );
    // Its own unsubscribe link: in the footer and in the RFC 8058 headers.
    const link = `https://api.x/api/email/unsubscribe/${recipient!.id}.sig`;
    expect(email.unsubscribeUrl).toBe(link);
    expect(email.html).toContain(`href="${link}"`);
    expect(recipient).toMatchObject({
      status: "SENT",
      sentAt: NOW,
      providerEmailId: "em_1",
    });
    // Nothing left: the next turn completes the campaign, and asks for none.
    expect(statusOf(sending.id)).toBe("SENDING");
    expect((await at(NOW)).next).toBeNull();
    expect(statusOf(sending.id)).toBe("COMPLETED");
  });

  it("puts each contact's data in its own e-mail, as text", async () => {
    const { at, campaign, audience, provider, templates } = setup();
    audience.add(1, { name: "Ana Souza" });
    audience.add(1, { name: "<b>Bia</b> Lima" });
    audience.add(1, { name: "" });
    const template = templates.seed({
      accountId: ACCOUNT,
      subject: 'Oi, {{contato.primeiro_nome | "cliente"}}!',
      html: '<p>{{contato.nome}}</p><a href="https://x.com?e={{contato.email}}">Ir</a>',
    });
    await campaign({ action: "start", templateId: template.id });
    await at(NOW);
    const sent = provider.sent.map(({ email }) => email);
    expect(sent.map(({ subject }) => subject).sort()).toEqual([
      "Oi, <b>Bia</b>!",
      "Oi, Ana!",
      "Oi, cliente!",
    ]);
    const bia = sent.find(({ subject }) => subject.includes("Bia"))?.html;
    expect(bia).toContain("<p>&lt;b&gt;Bia&lt;/b&gt; Lima</p>");
    expect(bia).toContain('href="https://x.com?e=p2%40x.com"');
  });

  it("sends ≤ the daily limit per UTC day: 250 at 100/day end on the 3rd day (AC-2)", async () => {
    const { at, campaign, audience, recipientsOf, statusOf, campaigns } =
      setup();
    audience.add(250);
    const start = new Date("2026-03-10T00:30:00Z");
    const sending = await campaign({ action: "start" }, start);

    const perDay = new Map<string, number>();
    let completedOn: string | null = null;
    for (let hour = 0; hour < 24 * 4 && !completedOn; hour++) {
      const now = new Date(start.getTime() + hour * HOUR_MS);
      const { sent } = await at(now);
      expect(sent).toBeLessThanOrEqual(SENDS_PER_TURN);
      const day = now.toISOString().slice(0, 10);
      perDay.set(day, (perDay.get(day) ?? 0) + sent);
      if (statusOf(sending.id) === "COMPLETED") completedOn = day;
    }

    expect([...perDay.values()].every((n) => n <= 100)).toBe(true);
    expect(perDay.get("2026-03-10")).toBe(100);
    expect(perDay.get("2026-03-11")).toBe(100);
    expect(completedOn).toBe("2026-03-12");
    expect(recipientsOf(sending.id).every((r) => r.status === "SENT")).toBe(
      true,
    );
    expect(
      campaigns.campaigns.get(sending.id)?.completedAt?.toISOString(),
    ).toMatch(/^2026-03-12/);
  });

  it("uses MillionSend's count when it is larger (test sends, other apps)", async () => {
    const { at, campaign, audience, provider } = setup();
    audience.add(60);
    await campaign({ action: "start" });
    provider.account = { ...provider.account, sentToday: 80 };
    expect((await at(NOW)).sent).toBe(20);
    // MillionSend now counts Pingo's 20 too.
    provider.account = { ...provider.account, sentToday: 100 };
    expect((await at(NOW)).sent).toBe(0);
  });

  it("interleaves the campaigns being sent in a batch", async () => {
    const { at, campaign, audience, provider } = setup();
    const contacts = audience.add(6);
    const a = await campaign({
      contactIds: contacts.slice(0, 3).map((c) => c.id),
      action: "start",
    });
    const b = await campaign({
      contactIds: contacts.slice(3).map((c) => c.id),
      action: "start",
    });
    await at(NOW);
    const order = provider.sent.map((s) => s.email.tags["pingo_campaign"]);
    expect(order).toHaveLength(6);
    expect(new Set(order)).toEqual(new Set([a.id, b.id]));
    // A, B, A, B… (whichever goes first): never the same twice in a row.
    expect(order.every((id, i) => i === 0 || id !== order[i - 1])).toBe(true);
  });

  describe("skips (AC-8)", () => {
    it("a deleted contact, one without an e-mail now, one unsubscribed before", async () => {
      const { at, campaign, audience, campaigns, recipientsOf, provider } =
        setup();
      const [gone, noEmail, unsubscribed, ok] = audience.add(4);
      const sending = await campaign({ action: "start" });
      audience.remove(gone!.id);
      audience.contacts.find((c) => c.id === noEmail!.id)!.email = null;
      // Unsubscribed (a link of an earlier campaign) after it was saved: the
      // address is suppressed, whatever its case.
      audience.suppress(ACCOUNT, unsubscribed!.email!.toUpperCase());

      expect(await at(NOW)).toMatchObject({ sent: 1, skipped: 3 });

      const byContact = new Map(
        recipientsOf(sending.id).map((r) => [r.contactId, r]),
      );
      expect(byContact.get(gone!.id)).toMatchObject({
        status: "SKIPPED",
        error: "contact_deleted",
      });
      expect(byContact.get(noEmail!.id)).toMatchObject({
        status: "SKIPPED",
        error: "no_email",
      });
      expect(byContact.get(unsubscribed!.id)).toMatchObject({
        status: "SKIPPED",
        error: "unsubscribed",
      });
      expect(provider.sent.map((s) => s.email.to)).toEqual([ok!.email]);
      await at(NOW);
      expect(campaigns.campaigns.get(sending.id)?.status).toBe("COMPLETED");
    });
  });

  describe("MillionSend's errors (AC-7)", () => {
    it("daily quota: back in the queue, nothing more for the day", async () => {
      const { at, campaign, audience, provider, connections, recipientsOf } =
        setup();
      audience.add(3);
      const sending = await campaign({ action: "start" });
      provider.failNext.push(
        emailProviderRejected("daily_quota_exceeded", 429),
      );

      expect(await at(NOW)).toMatchObject({
        sent: 0,
        next: new Date("2026-03-11T00:00:00Z"),
      });
      expect(recipientsOf(sending.id).map((r) => r.status)).toEqual([
        "QUEUED",
        "QUEUED",
        "QUEUED",
      ]);
      expect(connections.rows.get(ACCOUNT)?.quotaResetsAt).toEqual(
        new Date("2026-03-11T00:00:00Z"),
      );
      // Later the same day: not even asked.
      const calls = provider.checkedKeys.length;
      expect((await at(new Date("2026-03-10T20:00:00Z"))).sent).toBe(0);
      expect(provider.checkedKeys).toHaveLength(calls);
      // The next UTC day it goes on.
      expect((await at(new Date("2026-03-11T00:01:00Z"))).sent).toBe(3);
    });

    it("rate limit: back in the queue, the turn stops and comes back in a minute", async () => {
      const { at, campaign, audience, provider, recipientsOf } = setup();
      audience.add(3);
      const sending = await campaign({ action: "start" });
      provider.failNext.push(emailProviderRejected("rate_limit_exceeded", 429));
      expect(await at(NOW)).toMatchObject({
        sent: 0,
        next: new Date(NOW.getTime() + SHORT_WAIT_MS),
      });
      expect(recipientsOf(sending.id)[0]).toMatchObject({
        status: "QUEUED",
        attempts: 0,
      });
      expect((await at(NOW)).sent).toBe(3);
    });

    it("401: the connection is INVALID and its campaigns PAUSED", async () => {
      const { at, campaign, audience, provider, connections, statusOf } =
        setup();
      audience.add(2);
      const sending = await campaign({ action: "start" });
      provider.failNext.push(emailKeyInvalid());
      expect((await at(NOW)).next).toBeNull();
      expect(connections.rows.get(ACCOUNT)?.status).toBe("INVALID");
      expect(statusOf(sending.id)).toBe("PAUSED");
      expect((await connections.find(ACCOUNT))?.toDTO(null).status).toBe(
        "INVALID",
      );
    });

    it("403: the connection is PAUSED with the reason, and its campaigns too", async () => {
      const { at, campaign, audience, provider, connections, campaigns } =
        setup();
      audience.add(2);
      const sending = await campaign({ action: "start" });
      provider.failNext.push(emailProviderRejected("account_paused", 403));
      await at(NOW);
      expect(connections.rows.get(ACCOUNT)).toMatchObject({
        status: "PAUSED",
        pausedReason: "account_paused",
      });
      expect(campaigns.campaigns.get(sending.id)).toMatchObject({
        status: "PAUSED",
        pausedReason: "connection_paused",
      });
      // A paused connection pauses what is resumed, at its next turn.
      campaigns.campaigns.get(sending.id)!.status = "SENDING";
      await at(NOW);
      expect(campaigns.campaigns.get(sending.id)?.status).toBe("PAUSED");
    });

    it("suppressed: that recipient is SUPPRESSED, the others go on", async () => {
      const { at, campaign, audience, provider, recipientsOf } = setup();
      audience.add(2);
      const sending = await campaign({ action: "start" });
      provider.failNext.push(
        emailProviderRejected("all_recipients_suppressed", 422),
      );
      expect((await at(NOW)).sent).toBe(1);
      expect(recipientsOf(sending.id).map((r) => r.status)).toEqual([
        "SUPPRESSED",
        "SENT",
      ]);
    });

    it("another refusal: that recipient FAILED with the reason", async () => {
      const { at, campaign, audience, provider, recipientsOf } = setup();
      audience.add(1);
      const sending = await campaign({ action: "start" });
      provider.failNext.push(emailProviderRejected("validation_error", 422));
      await at(NOW);
      expect(recipientsOf(sending.id)[0]).toMatchObject({
        status: "FAILED",
        error: "validation_error",
      });
    });

    it("5xx: left SENDING with the attempt not counted, the account backs off, then the same key", async () => {
      const { at, campaign, audience, provider, recipientsOf, connections } =
        setup();
      audience.add(2);
      const sending = await campaign({ action: "start" });
      const [first] = recipientsOf(sending.id);
      provider.failNext.push(emailProviderUnavailable());

      expect(await at(NOW)).toMatchObject({
        sent: 0,
        next: new Date(NOW.getTime() + OUTAGE_BACKOFF_MS),
      });
      expect(first).toMatchObject({ status: "SENDING", attempts: 0 });
      expect(connections.rows.get(ACCOUNT)?.sendRetryAt).toEqual(
        new Date(NOW.getTime() + OUTAGE_BACKOFF_MS),
      );
      // Backing off: not even asked.
      const calls = provider.checkedKeys.length;
      expect(await at(new Date(NOW.getTime() + MINUTE_MS))).toMatchObject({
        sent: 0,
        next: new Date(NOW.getTime() + OUTAGE_BACKOFF_MS),
      });
      expect(provider.checkedKeys).toHaveLength(calls);

      expect((await at(new Date(NOW.getTime() + OUTAGE_BACKOFF_MS))).sent).toBe(
        2,
      );
      expect(provider.sent[0]?.email.idempotencyKey).toBe(first!.id);
      expect(first).toMatchObject({ status: "SENT", attempts: 1 });
    });

    it("an hour of outage leaves no FAILED row: everything goes once it ends", async () => {
      const { at, campaign, audience, provider, recipientsOf } = setup();
      audience.add(3);
      const sending = await campaign({ action: "start" });
      const send = provider.send.bind(provider);
      provider.send = async () => {
        throw emailProviderUnavailable();
      };
      for (let minute = 0; minute < 60; minute++) {
        await at(new Date(NOW.getTime() + minute * MINUTE_MS));
      }
      expect(
        recipientsOf(sending.id).filter((r) => r.status === "FAILED"),
      ).toHaveLength(0);

      provider.send = send;
      for (let minute = 60; minute < 70; minute++) {
        await at(new Date(NOW.getTime() + minute * MINUTE_MS));
      }
      expect(recipientsOf(sending.id).map((r) => r.status)).toEqual([
        "SENT",
        "SENT",
        "SENT",
      ]);
    });

    it("a daily quota 429 pauses until the UTC day after the 429 itself", async () => {
      const { at, campaign, audience, provider, connections } = setup();
      audience.add(2);
      await campaign({ action: "start" });
      // The turn starts before midnight; the 429 comes after it.
      const send = provider.send.bind(provider);
      provider.send = async () => {
        vi.setSystemTime(new Date("2026-03-11T00:00:05Z"));
        provider.send = send;
        throw emailProviderRejected("daily_quota_exceeded", 429);
      };
      await at(new Date("2026-03-10T23:59:59Z"));
      expect(connections.rows.get(ACCOUNT)?.quotaResetsAt).toEqual(
        new Date("2026-03-12T00:00:00Z"),
      );
    });

    it("stamps sent_at with the clock of the send, not of the turn", async () => {
      const { at, campaign, audience, provider, recipientsOf } = setup();
      audience.add(1);
      const sending = await campaign({ action: "start" });
      const send = provider.send.bind(provider);
      provider.send = async (key, email) => {
        vi.setSystemTime(new Date(NOW.getTime() + 9_000));
        return send(key, email);
      };
      await at(NOW);
      expect(recipientsOf(sending.id)[0]?.sentAt).toEqual(
        new Date(NOW.getTime() + 9_000),
      );
    });

    it("a failing usage check sends nothing this turn", async () => {
      const { at, campaign, audience, provider } = setup();
      audience.add(1);
      await campaign({ action: "start" });
      provider.failWith = emailProviderUnavailable();
      expect((await at(NOW)).sent).toBe(0);
      provider.failWith = null;
      expect((await at(new Date(NOW.getTime() + OUTAGE_BACKOFF_MS))).sent).toBe(
        1,
      );
    });
  });

  it("a usage that is refused (not an outage) waits a little, not a turn", async () => {
    const { at, campaign, audience, provider } = setup();
    audience.add(1);
    await campaign({ action: "start" });
    provider.failWith = emailProviderRejected("validation_error", 422);
    const { sent, next } = await at(NOW);
    expect(sent).toBe(0);
    expect(next).toEqual(new Date(NOW.getTime() + SHORT_WAIT_MS));
  });

  describe("the connection at send time", () => {
    it.each([
      ["missing", "disconnected"],
      ["INVALID", "connection_invalid"],
      ["PAUSED", "connection_paused"],
      ["unreadable", "key_unreadable"],
    ] as const)("%s pauses the campaigns (%s)", async (state, reason) => {
      const { at, campaign, audience, connections, campaigns, provider } =
        setup();
      audience.add(1);
      const sending = await campaign({ action: "start" });
      if (state === "missing") await connections.delete(ACCOUNT);
      else if (state === "unreadable")
        connections.rows.get(ACCOUNT)!.apiKey = null;
      else connections.rows.get(ACCOUNT)!.status = state;

      await at(NOW);

      expect(campaigns.campaigns.get(sending.id)).toMatchObject({
        status: "PAUSED",
        pausedReason: reason,
      });
      expect(provider.sent).toHaveLength(0);
    });
  });

  it("pauses the campaigns, sending nothing, when the unsubscribe link cannot be opened", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    const logger = mockLoggerProvider();
    const sut = new SendAccountEmailsUseCase(
      world.campaigns,
      world.connections,
      world.provider,
      world.audience,
      { ...links, usable: false },
      logger,
    );

    expect(await sut.execute(ACCOUNT, NOW)).toBeNull();

    expect(world.campaigns.campaigns.get(sending.id)).toMatchObject({
      status: "PAUSED",
      pausedReason: "unsubscribe_link_unusable",
    });
    expect(world.provider.sent).toHaveLength(0);
    expect(logger.error).toHaveBeenCalled();
  });

  it("sends nothing for an account another process holds", async () => {
    const { at, campaign, audience, campaigns, provider } = setup();
    audience.add(1);
    await campaign({ action: "start" });
    campaigns.locks.add(ACCOUNT);
    expect(await at(NOW)).toMatchObject({
      sent: 0,
      next: new Date(NOW.getTime() + SHORT_WAIT_MS),
    });
    expect(provider.sent).toHaveLength(0);
  });

  it("does not ask MillionSend's usage once Pingo's own count spends the day", async () => {
    const { at, campaign, audience, campaigns, connections, provider } =
      setup();
    audience.add(2);
    await campaign({ action: "start" });
    connections.rows.get(ACCOUNT)!.dailyLimit = 1;
    await at(NOW);
    const asked = provider.checkedKeys.length;
    expect(await at(NOW)).toMatchObject({
      sent: 0,
      next: new Date("2026-03-11T00:00:00Z"),
    });
    expect(provider.checkedKeys).toHaveLength(asked);
  });

  it("stops a campaign paused in the middle of a turn", async () => {
    const { at, campaign, audience, campaigns, provider } = setup();
    audience.add(3);
    const sending = await campaign({ action: "start" });
    const send = provider.send.bind(provider);
    provider.send = async (key, email) => {
      const result = await send(key, email);
      campaigns.campaigns.get(sending.id)!.status = "PAUSED";
      return result;
    };
    expect((await at(NOW)).sent).toBe(1);
  });

  it("never logs an e-mail address or a key", async () => {
    const { at, campaign, audience, provider, logger } = setup();
    audience.add(2, { email: "secret@x.com" });
    await campaign({ action: "start" });
    provider.failNext.push(emailProviderRejected("validation_error", 422));
    await at(NOW);
    const logged = JSON.stringify([
      ...logger.info.mock.calls,
      ...logger.warn.mock.calls,
      ...logger.error.mock.calls,
    ]);
    expect(logged).not.toContain("secret@x.com");
    expect(logged).not.toContain("ms_stored_key");
  });

  it("asks for no turn when the account has nothing to send", async () => {
    const { at } = setup();
    expect(await at(NOW)).toEqual({ sent: 0, skipped: 0, next: null });
  });

  it("sends only the account's own campaigns", async () => {
    const { at, campaign, audience, connections, provider } = setup();
    audience.add(1);
    await campaign({ action: "start" });
    connections.seed({ accountId: "account-2" });
    expect(await at(NOW, "account-2")).toMatchObject({ sent: 0, next: null });
    expect(provider.sent).toHaveLength(0);
  });

  it("pauses as disconnected, and asks for no turn, an account whose connection is gone", async () => {
    const { at, campaign, audience, connections, campaigns } = setup();
    audience.add(1);
    const sending = await campaign({ action: "start" });
    // The lease lives on the connection row: none to take.
    await connections.delete(ACCOUNT);
    expect(await at(NOW)).toMatchObject({ sent: 0, next: null });
    expect(campaigns.campaigns.get(sending.id)).toMatchObject({
      status: "PAUSED",
      pausedReason: "disconnected",
    });
  });
});
