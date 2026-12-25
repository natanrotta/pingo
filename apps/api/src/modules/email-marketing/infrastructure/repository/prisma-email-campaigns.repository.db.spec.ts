import { randomBytes, randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import type { Prisma } from "@generated/prisma/client";
import { AesGcmContentCipher } from "@core/provider/cipher/aes-gcm-content-cipher";
import { PrismaContactsRepository } from "@modules/contacts/infrastructure/repository/prisma-contacts.repository";
import { SendAccountEmailsUseCase } from "@modules/email-marketing/application/use-case/sends";
import type { CreateEmailCampaignData } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { noTestDatabase } from "@test/database";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { ContactsEmailAudience } from "../provider/contacts-email-audience.provider";
import { HmacUnsubscribeLinks } from "../provider/hmac-unsubscribe-links.provider";
import { PrismaEmailCampaignsRepository } from "./prisma-email-campaigns.repository";
import { PrismaEmailConnectionsRepository } from "./prisma-email-connections.repository";
import { PrismaEmailSendsRepository } from "./prisma-email-sends.repository";
import { PrismaEmailSuppressionsRepository } from "./prisma-email-suppressions.repository";
import { PrismaEmailTemplatesRepository } from "./prisma-email-templates.repository";

const copy = {
  subject: "Oi, tudo bem?",
  html: '<p>Oi</p><a href="https://cuidda.digital">Ir</a>',
};

describe.skipIf(noTestDatabase)("Prisma e-mail campaigns (Postgres)", () => {
  const cipher = new AesGcmContentCipher(randomBytes(32).toString("base64"));
  const campaigns = new PrismaEmailCampaignsRepository();
  const sends = new PrismaEmailSendsRepository();
  const templates = new PrismaEmailTemplatesRepository();
  const connections = new PrismaEmailConnectionsRepository(cipher);
  let accountId: string;
  let otherId: string;
  let templateId: string;

  const contacts = async (count: number, email = true) => {
    const rows = [];
    for (let i = 0; i < count; i++) {
      rows.push(
        await prisma.contact.create({
          data: {
            account_id: accountId,
            source: "MANUAL",
            name: `Pessoa ${i + 1}`,
            email: email ? `p${i + 1}-${randomUUID().slice(0, 8)}@x.com` : null,
          },
        }),
      );
    }
    return rows.map((row) => ({ contactId: row.id, email: row.email ?? "" }));
  };

  const base = (
    overrides: Partial<CreateEmailCampaignData> = {},
  ): CreateEmailCampaignData => ({
    name: "Campanha",
    templateId,
    status: "DRAFT",
    copy: null,
    scheduledAt: null,
    startedAt: null,
    recipients: [],
    ...overrides,
  });

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "campaigns" } }))
      .id;
    otherId = (await prisma.account.create({ data: { name: "other" } })).id;
    templateId = (await templates.create(accountId, { name: "T", ...copy })).id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherId] } },
    });
  });

  it("enforces the copy and schedule CHECKs", async () => {
    await expect(
      prisma.email_campaign.create({
        data: {
          account_id: accountId,
          name: "x",
          template_id: templateId,
          status: "SCHEDULED",
          ...{ subject: "s", html: "h" },
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.email_campaign.create({
        data: {
          account_id: accountId,
          name: "x",
          template_id: templateId,
          status: "SENDING",
        },
      }),
    ).rejects.toThrow();
  });

  it("cancels a draft, which never had a copy", async () => {
    const [a, b] = await contacts(2);
    const draft = await campaigns.create(
      accountId,
      base({ recipients: [a!, b!] }),
    );
    expect(await campaigns.cancel(otherId, draft.id, ["DRAFT"])).toBe(false);
    expect(await campaigns.cancel(accountId, draft.id, ["DRAFT"])).toBe(true);
    const canceled = await campaigns.findById(accountId, draft.id);
    expect(canceled).toMatchObject({ status: "CANCELED" });
    expect(canceled?.counts).toMatchObject({ QUEUED: 0, SKIPPED: 2, total: 2 });
    expect(
      (
        await prisma.email_campaign_recipient.findMany({
          where: { campaign_id: draft.id },
        })
      ).map((r) => [r.status, r.error]),
    ).toEqual([
      ["SKIPPED", "canceled"],
      ["SKIPPED", "canceled"],
    ]);
    expect(await campaigns.cancel(accountId, draft.id, ["DRAFT"])).toBe(false);
  });

  it("cancels a sending campaign: what was not sent is skipped, sent ones stay SENT", async () => {
    const [a, b, c] = await contacts(3);
    const sending = await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: new Date(),
        recipients: [a!, b!, c!],
      }),
    );
    const rows = await prisma.email_campaign_recipient.findMany({
      where: { campaign_id: sending.id },
      orderBy: { id: "asc" },
    });
    await sends.markSendingInternal(accountId, rows[0]!.id);
    await sends.settleInternal(accountId, rows[0]!.id, {
      status: "SENT",
      providerEmailId: "em",
      email: "x@x.com",
      at: new Date(),
    });
    await sends.markSendingInternal(accountId, rows[1]!.id);

    expect(
      await campaigns.cancel(accountId, sending.id, ["SENDING", "PAUSED"]),
    ).toBe(true);

    const after = await prisma.email_campaign_recipient.findMany({
      where: { campaign_id: sending.id },
      orderBy: { id: "asc" },
    });
    expect(after.map((r) => [r.status, r.error])).toEqual([
      ["SENT", null],
      ["SKIPPED", "canceled"],
      ["SKIPPED", "canceled"],
    ]);
    // A late settle of the in-flight one cannot turn it back to QUEUED.
    await sends.settleInternal(accountId, rows[1]!.id, { status: "QUEUED" });
    expect(
      (
        await prisma.email_campaign_recipient.findUniqueOrThrow({
          where: { id: rows[1]!.id },
        })
      ).status,
    ).toBe("SKIPPED");
  });

  it("pages recipients by id, by status, inside the account", async () => {
    const recipients = await contacts(5);
    const campaign = await campaigns.create(accountId, base({ recipients }));
    const seen: string[] = [];
    let after: string | undefined;
    for (let page = 0; page < 3; page++) {
      const { recipients: rows, next } = await campaigns.listRecipients(
        accountId,
        campaign.id,
        { limit: 2, after },
      );
      seen.push(...rows.map((r) => r.id));
      after = next ?? undefined;
      if (page < 2) expect(next).not.toBeNull();
      else expect(next).toBeNull();
    }
    expect(seen).toHaveLength(5);
    expect([...seen].sort()).toEqual(seen);
    expect(
      (
        await campaigns.listRecipients(accountId, campaign.id, {
          limit: 10,
          status: "SENT",
        })
      ).recipients,
    ).toEqual([]);
    expect(
      (await campaigns.listRecipients(otherId, campaign.id, { limit: 10 }))
        .recipients,
    ).toEqual([]);
  });

  it("searches recipients by e-mail or live contact name, case ignored, with the status and the keyset", async () => {
    const recipients = await contacts(4);
    await prisma.contact.update({
      where: { id: recipients[0]!.contactId },
      data: { name: "Ana Souza" },
    });
    await prisma.contact.update({
      where: { id: recipients[1]!.contactId },
      data: { name: "Mariana 100%_" },
    });
    const campaign = await campaigns.create(accountId, base({ recipients }));
    const search = (
      term: string,
      more: { status?: "SENT"; after?: string; limit?: number } = {},
    ) =>
      campaigns.listRecipients(accountId, campaign.id, {
        limit: 10,
        search: term,
        ...more,
      });
    const emails = async (term: string) =>
      (await search(term)).recipients.map((r) => r.toDTO(null).email).sort();

    expect(await emails("ANA")).toEqual(
      [recipients[0]!.email, recipients[1]!.email].sort(),
    );
    expect(await emails(recipients[2]!.email.toUpperCase())).toEqual([
      recipients[2]!.email,
    ]);
    // A wildcard of LIKE is a plain character.
    expect(await emails("100%_")).toEqual([recipients[1]!.email]);
    expect(await emails("0%")).toEqual([recipients[1]!.email]);
    expect(await emails("pessoa")).toEqual(
      [recipients[2]!.email, recipients[3]!.email].sort(),
    );
    expect((await search("ana", { status: "SENT" })).recipients).toEqual([]);

    const first = await search("@x.com", { limit: 3 });
    expect(first.recipients).toHaveLength(3);
    const rest = await search("@x.com", {
      limit: 3,
      after: first.next ?? undefined,
    });
    expect(rest.recipients).toHaveLength(1);
    expect(rest.next).toBeNull();

    // A deleted contact is not found by its name, only by the e-mail.
    await prisma.contact.update({
      where: { id: recipients[0]!.contactId },
      data: { deleted_at: new Date() },
    });
    expect(await emails("souza")).toEqual([]);
    expect(await emails(recipients[0]!.email)).toEqual([recipients[0]!.email]);
    expect(
      (
        await campaigns.listRecipients(otherId, campaign.id, {
          limit: 10,
          search: "pessoa",
        })
      ).recipients,
    ).toEqual([]);
  });

  it("keeps a campaign working when its template is deleted (AC-9)", async () => {
    const [a] = await contacts(1);
    const campaign = await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: new Date(),
        recipients: [a!],
      }),
    );
    expect(
      (await templates.findById(accountId, templateId))?.toJSON().campaignCount,
    ).toBe(1);
    await templates.update(accountId, templateId, { subject: "editado" });
    await templates.softDelete(accountId, templateId);
    expect(await campaigns.findById(accountId, campaign.id)).toMatchObject({
      copy: { subject: copy.subject },
    });
    expect(
      (await campaigns.findById(accountId, campaign.id))?.toJSON(),
    ).toMatchObject({
      templateDeleted: true,
      subject: copy.subject,
    });
    expect(await sends.sendingCampaignsInternal(accountId)).toHaveLength(1);
  });

  it("starts a due schedule once, from any fresh instance, and names its account (AC-4)", async () => {
    const at = new Date(Date.now() + 10 * 60_000);
    const [a] = await contacts(1);
    const campaign = await campaigns.create(
      accountId,
      base({ status: "SCHEDULED", copy, scheduledAt: at, recipients: [a!] }),
    );
    expect(
      await new PrismaEmailSendsRepository().startDueInternal(
        campaign.id,
        new Date(),
      ),
    ).toBeNull();
    const runAt = new Date(at.getTime() + 1000);
    // Two jobs at once: one of them starts it.
    const started = await Promise.all([
      new PrismaEmailSendsRepository().startDueInternal(campaign.id, runAt),
      new PrismaEmailSendsRepository().startDueInternal(campaign.id, runAt),
    ]);
    expect(started.filter(Boolean)).toEqual([accountId]);
    const row = await prisma.email_campaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });
    expect(row).toMatchObject({ status: "SENDING", started_at: runAt });
    expect(await sends.startDueInternal(randomUUID(), runAt)).toBeNull();
  });

  it("claims stale sends first, then the queue in turns, and completes", async () => {
    const recipients = await contacts(4);
    const started = new Date("2026-01-01T12:00:00Z");
    const one = await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: started,
        recipients: recipients.slice(0, 3),
      }),
    );
    const two = await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: new Date(started.getTime() + 1000),
        recipients: recipients.slice(3),
      }),
    );
    const rows = await prisma.email_campaign_recipient.findMany({
      where: { campaign_id: one.id },
      orderBy: { id: "asc" },
    });
    expect(await sends.markSendingInternal(otherId, rows[2]!.id)).toBe(false);
    expect(await sends.markSendingInternal(accountId, rows[2]!.id)).toBe(true);

    const claimed = await sends.claimableInternal(accountId, 10);
    expect(claimed.map((r) => r.campaignId)).toEqual([
      one.id,
      one.id,
      two.id,
      one.id,
    ]);
    expect(claimed[0]).toMatchObject({ id: rows[2]!.id });
    expect(await sends.claimableInternal(otherId, 10)).toEqual([]);

    for (const r of claimed) {
      await sends.settleInternal(accountId, r.id, {
        status: "SENT",
        providerEmailId: `em-${r.id}`,
        email: "x@x.com",
        at: new Date(),
      });
    }
    expect(await sends.completeFinishedInternal(accountId, new Date())).toBe(2);
    expect((await campaigns.findById(accountId, one.id))?.status).toBe(
      "COMPLETED",
    );
  });

  it("stops marking a recipient once its campaign is paused", async () => {
    const [a] = await contacts(1);
    const campaign = await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: new Date(),
        recipients: [a!],
      }),
    );
    await campaigns.transition(accountId, campaign.id, {
      from: ["SENDING"],
      to: "PAUSED",
      pausedReason: "user",
    });
    const [row] = await prisma.email_campaign_recipient.findMany({
      where: { campaign_id: campaign.id },
    });
    expect(await sends.markSendingInternal(accountId, row!.id)).toBe(false);
  });

  const connect = (account: string, overrides: Record<string, unknown> = {}) =>
    prisma.millionsend_connector_auth.create({
      data: {
        account_id: account,
        api_key_encrypted: "sealed",
        api_key_last4: "1234",
        from_name: "Cuidda",
        from_email: "a@cuidda.digital",
        domain: "cuidda.digital",
        provider_domain_id: "d1",
        plan_daily_limit: 100,
        ...overrides,
      },
    });

  it("says until when an account's sends wait: the later of its quota and its outage", async () => {
    const now = new Date();
    const inMinutes = (m: number) => new Date(now.getTime() + m * 60_000);
    await connect(accountId, {
      quota_resets_at: inMinutes(60),
      send_retry_at: inMinutes(5),
    });
    expect(await sends.pausedUntilInternal(accountId, now)).toEqual(
      inMinutes(60),
    );
    expect(
      await sends.pausedUntilInternal(accountId, inMinutes(61)),
    ).toBeNull();
    expect(await sends.pausedUntilInternal(otherId, now)).toBeNull();
  });

  it("lists what the jobs left: the accounts sending and the schedules", async () => {
    const [a, b] = await contacts(2);
    const at = new Date(Date.now() + 3600_000);
    await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: new Date(),
        recipients: [a!],
      }),
    );
    const scheduled = await campaigns.create(
      accountId,
      base({ status: "SCHEDULED", copy, scheduledAt: at, recipients: [b!] }),
    );
    await campaigns.create(accountId, base());
    const pending = await sends.pendingInternal();
    expect(pending.accountIds.filter((id) => id === accountId)).toEqual([
      accountId,
    ]);
    expect(
      pending.scheduled.filter((s) => s.campaignId === scheduled.id),
    ).toEqual([{ campaignId: scheduled.id, scheduledAt: at }]);
  });

  it("holds one lease per account at a time, without a transaction", async () => {
    await connect(accountId);
    await connect(otherId);
    let inner: { acquired: boolean } | null = null;
    let other: { acquired: boolean } | null = null;
    const outer = await sends.withAccountLeaseInternal(
      accountId,
      60_000,
      async () => {
        inner = await sends.withAccountLeaseInternal(
          accountId,
          60_000,
          async () => 1,
        );
        // Another account is not held by it.
        other = await sends.withAccountLeaseInternal(
          otherId,
          60_000,
          async () => 4,
        );
        return 2;
      },
    );
    expect(outer).toEqual({ acquired: true, value: 2 });
    expect(inner).toEqual({ acquired: false });
    expect(other).toEqual({ acquired: true, value: 4 });
    // Released: taken again.
    expect(
      await sends.withAccountLeaseInternal(accountId, 60_000, async () => 5),
    ).toEqual({ acquired: true, value: 5 });
    // A lease that ran out is taken again.
    await prisma.millionsend_connector_auth.update({
      where: { account_id: otherId },
      data: {
        send_lease_id: "dead",
        send_lease_until: new Date(Date.now() - 1),
      },
    });
    expect(
      await sends.withAccountLeaseInternal(otherId, 60_000, async () => 3),
    ).toEqual({ acquired: true, value: 3 });
  });

  it("counts the account's sends of the day, the ones in flight too", async () => {
    await connect(accountId);
    const [a, b, c] = await contacts(3);
    const campaign = await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: new Date(),
        recipients: [a!, b!, c!],
      }),
    );
    const rows = await prisma.email_campaign_recipient.findMany({
      where: { campaign_id: campaign.id },
      orderBy: { id: "asc" },
    });
    const now = new Date();
    const day = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const sent = (id: string, at: Date) =>
      prisma.email_campaign_recipient.update({
        where: { id },
        data: { status: "SENT", sent_at: at },
      });
    await sent(rows[0]!.id, new Date(day.getTime() - 1));
    expect(await sends.countSentSinceInternal(accountId, day)).toBe(0);
    await sent(rows[1]!.id, now);
    expect(await sends.countSentSinceInternal(accountId, day)).toBe(1);
    await prisma.email_campaign_recipient.update({
      where: { id: rows[2]!.id },
      data: { status: "SENDING" },
    });
    expect(await sends.countSentSinceInternal(accountId, day)).toBe(2);
    expect(await sends.countSentSinceInternal(otherId, day)).toBe(0);
  });

  it("finds who an unsubscribe link names, suppresses the address and stamps the recipient", async () => {
    await connect(accountId, { from_name: "Loja da Ana" });
    const [a] = await contacts(1);
    const campaign = await campaigns.create(
      accountId,
      base({ recipients: [a!] }),
    );
    const [row] = await prisma.email_campaign_recipient.findMany({
      where: { campaign_id: campaign.id },
    });
    expect(await sends.unsubscribeTargetInternal(row!.id)).toEqual({
      accountId,
      contactId: a!.contactId,
      email: a!.email,
      fromName: "Loja da Ana",
    });
    expect(await sends.unsubscribeTargetInternal(randomUUID())).toBeNull();
    const first = new Date("2026-03-10T12:00:00Z");
    await sends.markUnsubscribedInternal(otherId, row!.id, first);
    await sends.markUnsubscribedInternal(accountId, row!.id, first);
    await sends.markUnsubscribedInternal(accountId, row!.id, new Date());
    expect(
      (
        await prisma.email_campaign_recipient.findUniqueOrThrow({
          where: { id: row!.id },
        })
      ).unsubscribed_at,
    ).toEqual(first);

    const suppressions = new PrismaEmailSuppressionsRepository();
    await suppressions.suppressInternal(
      accountId,
      a!.email.toUpperCase(),
      "unsubscribed",
      row!.id,
    );
    // A second click: the first row stays.
    await suppressions.suppressInternal(
      accountId,
      a!.email,
      "unsubscribed",
      null,
    );
    expect(
      await prisma.email_suppression.findMany({
        where: { account_id: { in: [accountId, otherId] } },
        select: { email: true, reason: true, source_recipient_id: true },
      }),
    ).toEqual([
      { email: a!.email, reason: "unsubscribed", source_recipient_id: row!.id },
    ]);
    // Stored in lower case only (the CHECK).
    await expect(
      prisma.email_suppression.create({
        data: {
          account_id: otherId,
          email: "Ana@X.com",
          reason: "unsubscribed",
        },
      }),
    ).rejects.toThrow();
    expect(
      await suppressions.findSuppressed(accountId, [
        a!.email.toUpperCase(),
        "nobody@x.com",
      ]),
    ).toEqual(new Set([a!.email]));
    expect(await suppressions.findSuppressed(otherId, [a!.email])).toEqual(
      new Set(),
    );

    // The contact deleted and created again with the address: the audience
    // still reads it suppressed.
    await prisma.contact.update({
      where: { id: a!.contactId },
      data: { deleted_at: new Date() },
    });
    const again = await prisma.contact.create({
      data: {
        account_id: accountId,
        source: "MANUAL",
        name: "Ana de novo",
        email: a!.email,
      },
    });
    const audience = new ContactsEmailAudience(
      new PrismaContactsRepository(),
      suppressions,
    );
    expect(
      await audience.find(accountId, { contactIds: [again.id] }, 1),
    ).toEqual([
      expect.objectContaining({ id: again.id, emailUnsubscribed: true }),
    ]);
  });

  it("resolves an audience filter by the campaigns a contact was in", async () => {
    const [a, b, c] = await contacts(3);
    const first = await campaigns.create(
      accountId,
      base({ recipients: [a!, b!] }),
    );
    // Canceled: its recipients were skipped, so they never took part.
    const canceled = await campaigns.create(
      accountId,
      base({ recipients: [c!] }),
    );
    await campaigns.cancel(accountId, canceled.id, ["DRAFT"]);
    const audience = new ContactsEmailAudience(
      new PrismaContactsRepository(),
      new PrismaEmailSuppressionsRepository(),
    );
    const ids = async (campaignFilter: {
      participated?: string[];
      notParticipated?: string[];
      opened?: string[];
      clicked?: string[];
    }) =>
      (
        await audience.find(
          accountId,
          { tagMatch: "any", campaigns: campaignFilter },
          100,
        )
      )
        .map((contact) => contact.id)
        .sort();
    expect(await ids({ participated: [first.id] })).toEqual(
      [a!.contactId, b!.contactId].sort(),
    );
    expect(await ids({ notParticipated: [first.id] })).toEqual([c!.contactId]);
    expect(await ids({ participated: [canceled.id] })).toEqual([]);
    expect(await ids({ opened: [first.id] })).toEqual([]);
    await prisma.email_campaign_recipient.updateMany({
      where: { campaign_id: first.id, contact_id: a!.contactId },
      data: { opened_at: new Date(), clicked_at: new Date() },
    });
    await prisma.email_campaign_recipient.updateMany({
      where: { campaign_id: first.id, contact_id: b!.contactId },
      data: { opened_at: new Date() },
    });
    expect(await ids({ opened: [first.id] })).toEqual(
      [a!.contactId, b!.contactId].sort(),
    );
    expect(await ids({ clicked: [first.id] })).toEqual([a!.contactId]);
    expect(await ids({ opened: [first.id, canceled.id] })).toEqual([]);
    // Another account resolves none of this account's campaign.
    expect(
      await audience.find(
        otherId,
        { tagMatch: "any", campaigns: { participated: [first.id] } },
        100,
      ),
    ).toEqual([]);
  });

  it("the job skips a suppressed address and sends the rest", async () => {
    await connections.save(accountId, {
      apiKey: "ms_db_spec_key_1234",
      fromName: "Cuidda",
      fromEmail: "a@cuidda.digital",
      replyTo: null,
      domain: "cuidda.digital",
      providerDomainId: "d1",
      planDailyLimit: 30,
    });
    const [kept, suppressed] = await contacts(2);
    await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: new Date(),
        recipients: [kept!, suppressed!],
      }),
    );
    const suppressions = new PrismaEmailSuppressionsRepository();
    await suppressions.suppressInternal(
      accountId,
      suppressed!.email,
      "unsubscribed",
      null,
    );
    const provider = new FakeEmailCampaignProvider();
    provider.account = { ...provider.account, sentToday: 0, dailyLimit: 30 };

    await new SendAccountEmailsUseCase(
      new PrismaEmailSendsRepository(),
      connections,
      provider,
      new ContactsEmailAudience(new PrismaContactsRepository(), suppressions),
      new HmacUnsubscribeLinks(["db-spec-secret"], "https://api.x"),
      mockLoggerProvider(),
    ).execute(accountId);

    expect(provider.sent.map((s) => s.email.to)).toEqual([kept!.email]);
    expect(
      await prisma.email_campaign_recipient.findMany({
        where: { account_id: accountId },
        select: { contact_id: true, status: true, error: true },
        orderBy: { status: "asc" },
      }),
    ).toEqual(
      expect.arrayContaining([
        { contact_id: kept!.contactId, status: "SENT", error: null },
        {
          contact_id: suppressed!.contactId,
          status: "SKIPPED",
          error: "unsubscribed",
        },
      ]),
    );
  });

  it("two jobs of an account at once never send twice nor past the quota (AC-3)", async () => {
    await connections.save(accountId, {
      apiKey: "ms_db_spec_key_1234",
      fromName: "Cuidda",
      fromEmail: "a@cuidda.digital",
      replyTo: null,
      domain: "cuidda.digital",
      providerDomainId: "d1",
      planDailyLimit: 30,
    });
    const recipients = await contacts(45);
    await campaigns.create(
      accountId,
      base({ status: "SENDING", copy, startedAt: new Date(), recipients }),
    );
    const provider = new FakeEmailCampaignProvider();
    provider.account = { ...provider.account, sentToday: 0, dailyLimit: 30 };
    const send = provider.send.bind(provider);
    provider.send = async (key, email) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return send(key, email);
    };
    const audience = new ContactsEmailAudience(
      new PrismaContactsRepository(),
      new PrismaEmailSuppressionsRepository(),
    );
    const loop = () =>
      new SendAccountEmailsUseCase(
        new PrismaEmailSendsRepository(),
        connections,
        provider,
        audience,
        new HmacUnsubscribeLinks(["db-spec-secret"], "https://api.x"),
        mockLoggerProvider(),
      );

    const turn = () =>
      Promise.all([loop().execute(accountId), loop().execute(accountId)]);
    await turn();
    await turn();

    const keys = provider.sent
      .filter((s) => s.email.tags["pingo_campaign"])
      .map((s) => s.email.idempotencyKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(30);
    expect(
      await prisma.email_campaign_recipient.count({
        where: { account_id: accountId, status: "SENT" },
      }),
    ).toBe(30);
  }, 30_000);

  it("counts the funnel and the problems of each campaign in one aggregate, scoped to the account (AC-7)", async () => {
    const audience = await contacts(6);
    const campaign = await campaigns.create(
      accountId,
      base({
        status: "SENDING",
        copy,
        startedAt: new Date(),
        recipients: audience,
      }),
    );
    const other = await campaigns.create(
      accountId,
      base({ name: "Outra", recipients: (await contacts(1)).slice(0, 1) }),
    );
    const rows = await prisma.email_campaign_recipient.findMany({
      where: { campaign_id: campaign.id },
      orderBy: { id: "asc" },
    });
    const t = new Date("2026-12-01T12:00:00Z");
    const set = (i: number, data: Prisma.email_campaign_recipientUpdateInput) =>
      prisma.email_campaign_recipient.update({
        where: { id: rows[i]!.id },
        data,
      });
    // 5 sent: 3 delivered (2 opened, 1 of them clicked), 1 bounced, 1
    // complained after its delivery; 1 skipped.
    await set(0, {
      status: "DELIVERED",
      sent_at: t,
      delivered_at: t,
      opened_at: t,
      clicked_at: t,
    });
    await set(1, {
      status: "DELIVERED",
      sent_at: t,
      delivered_at: t,
      opened_at: t,
      unsubscribed_at: t,
    });
    await set(2, { status: "DELIVERED", sent_at: t, delivered_at: t });
    await set(3, { status: "BOUNCED", sent_at: t, bounced_at: t });
    await set(4, {
      status: "COMPLAINED",
      sent_at: t,
      delivered_at: t,
      complained_at: t,
    });
    await set(5, { status: "SKIPPED" });

    const found = (await campaigns.findById(accountId, campaign.id))!.toJSON();
    expect(found.counts).toMatchObject({
      total: 6,
      DELIVERED: 3,
      BOUNCED: 1,
      COMPLAINED: 1,
      SKIPPED: 1,
    });
    expect(found.metrics).toMatchObject({
      audience: 6,
      sent: 5,
      delivered: 4,
      opened: 2,
      clicked: 1,
      bounced: 1,
      complained: 1,
      unsubscribed: 1,
      skipped: 1,
      rates: {
        delivered: 4 / 5,
        opened: 2 / 4,
        clicked: 1 / 4,
        clickedOfOpened: 1 / 2,
      },
    });
    expect(found.metrics.lastActivityAt).toEqual(expect.any(String));

    const listed = await campaigns.list(accountId, {}, 10);
    expect(
      listed.find((c) => c.id === other.id)?.toJSON().metrics,
    ).toMatchObject({
      audience: 1,
      sent: 0,
      rates: { delivered: null },
    });
    expect(await campaigns.findById(otherId, campaign.id)).toBeNull();

    const happened = (i: number, type: string) => ({
      account_id: accountId,
      campaign_id: campaign.id,
      recipient_id: rows[i]!.id,
      contact_id: rows[i]!.contact_id,
      type,
      occurred_at: t,
    });
    await prisma.email_recipient_event.createMany({
      data: [
        happened(0, "OPENED"),
        happened(0, "CLICKED"),
        happened(1, "OPENED"),
        { ...happened(1, "OPENED"), occurred_at: new Date(t.getTime() + 1) },
      ],
    });
    const opened = await campaigns.listRecipients(accountId, campaign.id, {
      event: "OPENED",
      limit: 10,
    });
    expect(opened.recipients.map((r) => r.id)).toEqual([
      rows[0]!.id,
      rows[1]!.id,
    ]);
    // Opened twice, and once in the list.
    expect(opened.recipients.map((r) => r.toDTO(null).event?.count)).toEqual([
      1, 2,
    ]);
    const clicked = await campaigns.listRecipients(accountId, campaign.id, {
      event: "CLICKED",
      limit: 10,
    });
    expect(clicked.recipients.map((r) => r.toDTO(null).clickedAt)).toEqual([
      t.toISOString(),
    ]);
  });
});
