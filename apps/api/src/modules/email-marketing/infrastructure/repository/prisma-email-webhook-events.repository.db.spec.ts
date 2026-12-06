import { randomBytes, randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { AesGcmContentCipher } from "@core/provider/cipher/aes-gcm-content-cipher";
import type { EmailWebhookDelivery } from "@modules/email-marketing/domain/repository/email-webhook-events-repository.interface";
import {
  webhookChangeOf,
  type EmailWebhookEventInput,
} from "@modules/email-marketing/domain/value-object/email-webhook-change";
import { noTestDatabase } from "@test/database";
import { PrismaEmailCampaignsRepository } from "./prisma-email-campaigns.repository";
import { PrismaEmailConnectionsRepository } from "./prisma-email-connections.repository";
import { PrismaEmailSendsRepository } from "./prisma-email-sends.repository";
import { PrismaEmailTemplatesRepository } from "./prisma-email-templates.repository";
import { PrismaEmailWebhookEventsRepository } from "./prisma-email-webhook-events.repository";

const copy = {
  subject: "Oi",
  preheader: null,
  ctaUrl: "https://cuidda.digital",
  html: '<p>Oi</p><a href="{{cta_url}}">Ir</a>',
};

const T0 = new Date("2026-12-01T12:00:00Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

describe.skipIf(noTestDatabase)(
  "Prisma e-mail webhook events (Postgres)",
  () => {
    const cipher = new AesGcmContentCipher(randomBytes(32).toString("base64"));
    const events = new PrismaEmailWebhookEventsRepository();
    const campaigns = new PrismaEmailCampaignsRepository();
    const connections = new PrismaEmailConnectionsRepository(cipher);
    const templates = new PrismaEmailTemplatesRepository();
    const sends = new PrismaEmailSendsRepository();
    let accountId: string;
    let otherId: string;
    let campaignId: string;
    let recipientId: string;
    let emailId: string;
    let address: string;

    /** Applies one event as the use case does. */
    const apply = (
      event: EmailWebhookEventInput,
      overrides: Partial<EmailWebhookDelivery> = {},
    ) =>
      events.applyInternal({
        accountId,
        webhookId: `msg_${randomUUID()}`,
        type: event.type,
        receivedAt: new Date(),
        change: webhookChangeOf(event),
        recordUnknown: false,
        ...overrides,
      });

    const recipient = () =>
      prisma.email_campaign_recipient.findUniqueOrThrow({
        where: { id: recipientId },
      });

    const connection = () =>
      prisma.millionsend_connector_auth.findUniqueOrThrow({
        where: { account_id: accountId },
      });

    beforeEach(async () => {
      accountId = (await prisma.account.create({ data: { name: "webhook" } }))
        .id;
      otherId = (await prisma.account.create({ data: { name: "other" } })).id;
      address = `ana-${randomUUID().slice(0, 8)}@x.com`;
      const contact = await prisma.contact.create({
        data: {
          account_id: accountId,
          source: "MANUAL",
          name: "Ana",
          email: address,
        },
      });
      const templateId = (
        await templates.create(accountId, { name: "T", ...copy })
      ).id;
      campaignId = (
        await campaigns.create(accountId, {
          name: "Campanha",
          templateId,
          abTest: null,
          status: "SENDING",
          copy,
          scheduledAt: null,
          startedAt: T0,
          recipients: [{ contactId: contact.id, email: address }],
        })
      ).id;
      emailId = `em_${randomUUID()}`;
      const row = await prisma.email_campaign_recipient.findFirstOrThrow({
        where: { campaign_id: campaignId },
      });
      recipientId = row.id;
      await prisma.email_campaign_recipient.update({
        where: { id: recipientId },
        data: { status: "SENDING", provider_email_id: emailId },
      });
      await connections.save(accountId, {
        apiKey: "ms_db_spec_key_1234",
        fromName: "Cuidda",
        fromEmail: "a@cuidda.digital",
        replyTo: null,
        domain: "cuidda.digital",
        providerDomainId: "d1",
        dailyLimit: 100,
      });
    });

    afterEach(async () => {
      await prisma.account.deleteMany({
        where: { id: { in: [accountId, otherId] } },
      });
    });

    it("applies a delivery once, however many times it comes (AC-4)", async () => {
      const delivered = {
        type: "email.delivered",
        createdAt: at(5),
        emailId: "",
      } as const;
      const webhookId = `msg_${randomUUID()}`;
      expect(await apply({ ...delivered, emailId }, { webhookId })).toBe(
        "applied",
      );
      expect(await apply({ ...delivered, emailId }, { webhookId })).toBe(
        "duplicate",
      );
      expect(
        await prisma.email_webhook_event.count({
          where: { account_id: accountId },
        }),
      ).toBe(1);
      // The same id at another account is another delivery.
      expect(
        await events.applyInternal({
          accountId: otherId,
          webhookId,
          type: "email.delivered",
          receivedAt: new Date(),
          change: { target: "none" },
          recordUnknown: true,
        }),
      ).toBe("applied");
      expect((await connection()).last_event_at).not.toBeNull();
    });

    it("takes events in any order: delivered before sent, dates never move back", async () => {
      await apply({ type: "email.delivered", createdAt: at(5), emailId });
      await apply({ type: "email.sent", createdAt: at(1), emailId });
      let row = await recipient();
      expect(row.status).toBe("DELIVERED");
      expect(row.sent_at).toEqual(at(1));
      expect(row.delivered_at).toEqual(at(5));

      await apply({ type: "email.delivered", createdAt: at(50), emailId });
      await apply({ type: "email.sent", createdAt: at(40), emailId });
      row = await recipient();
      expect(row.delivered_at).toEqual(at(5));
    });

    it("a lower status never takes a higher one back (AC-4)", async () => {
      await apply({ type: "email.complained", createdAt: at(60), emailId });
      await apply({ type: "email.delivered", createdAt: at(5), emailId });
      await apply({
        type: "email.bounced",
        createdAt: at(70),
        emailId,
        bounceType: "Transient",
      });
      await apply({
        type: "email.opened",
        createdAt: at(80),
        emailId,
        openAt: at(80),
        openReason: null,
      });
      const row = await recipient();
      expect(row.status).toBe("COMPLAINED");
      expect(row.complained_at).toEqual(at(60));
      // The dates still count for the funnel.
      expect(row.delivered_at).toEqual(at(5));
      expect(row.opened_at).toEqual(at(80));
    });

    it("suppresses a permanent bounce, a complaint and MillionSend's list, never a transient bounce (AC-5)", async () => {
      await apply({
        type: "email.bounced",
        createdAt: at(2),
        emailId,
        bounceType: "Transient",
      });
      expect(
        await prisma.email_suppression.count({
          where: { account_id: accountId },
        }),
      ).toBe(0);
      expect((await recipient()).error).toBe("bounce_transient");

      await apply({
        type: "email.bounced",
        createdAt: at(3),
        emailId,
        bounceType: "Permanent",
      });
      // Its own status keeps the first bounce; the list gets the address.
      const suppression = await prisma.email_suppression.findFirstOrThrow({
        where: { account_id: accountId },
      });
      expect(suppression).toMatchObject({
        email: address.toLowerCase(),
        reason: "bounced",
        source_recipient_id: recipientId,
      });

      // A later complaint keeps the first reason on the list.
      await apply({ type: "email.complained", createdAt: at(9), emailId });
      expect(
        await prisma.email_suppression.findMany({
          where: { account_id: accountId },
        }),
      ).toHaveLength(1);
      expect((await recipient()).status).toBe("COMPLAINED");
    });

    it("adds MillionSend's own suppression list, and only that reason", async () => {
      await apply({
        type: "email.suppressed",
        createdAt: at(1),
        emailId,
        reason: "invalid_domain",
      });
      expect(
        await prisma.email_suppression.count({
          where: { account_id: accountId },
        }),
      ).toBe(0);
      await prisma.email_campaign_recipient.update({
        where: { id: recipientId },
        data: { status: "SENDING", error: null },
      });
      await apply({
        type: "email.suppressed",
        createdAt: at(2),
        emailId,
        reason: "recipient_suppressed",
      });
      expect(
        await prisma.email_suppression.findFirstOrThrow({
          where: { account_id: accountId },
        }),
      ).toMatchObject({ reason: "suppressed" });
    });

    it("a click opens too; a prefetched click takes both back, a real open stays", async () => {
      await apply({
        type: "email.clicked",
        createdAt: at(30),
        emailId,
        clickAt: at(30),
      });
      let row = await recipient();
      expect(row.clicked_at).toEqual(at(30));
      expect(row.opened_at).toEqual(new Date(at(30).getTime() - 1));
      expect(row.opened_by_click).toBe(true);

      await apply({
        type: "email.prefetched",
        createdAt: at(31),
        emailId,
        clickAt: at(30),
      });
      row = await recipient();
      expect(row.clicked_at).toBeNull();
      expect(row.opened_at).toBeNull();

      // A real open, then a machine's click: only the click goes.
      await apply({
        type: "email.opened",
        createdAt: at(40),
        emailId,
        openAt: at(40),
        openReason: null,
      });
      await apply({
        type: "email.clicked",
        createdAt: at(50),
        emailId,
        clickAt: at(50),
      });
      await apply({
        type: "email.prefetched",
        createdAt: at(51),
        emailId,
        clickAt: at(50),
      });
      row = await recipient();
      expect(row.clicked_at).toBeNull();
      expect(row.opened_at).toEqual(at(40));
    });

    it("records nothing for an e-mail no recipient has yet, unless told to", async () => {
      const event = {
        type: "email.delivered",
        createdAt: at(1),
        emailId: "em_unknown",
      } as const;
      expect(await apply(event)).toBe("unknown_email");
      expect(
        await prisma.email_webhook_event.count({
          where: { account_id: accountId },
        }),
      ).toBe(0);
      expect(await apply(event, { recordUnknown: true })).toBe("ignored");
      expect(
        await prisma.email_webhook_event.count({
          where: { account_id: accountId },
        }),
      ).toBe(1);
    });

    it("moves the quota's reset only forward (AC-6)", async () => {
      const reset = new Date("2026-12-02T00:00:00Z");
      await apply({ type: "quota.reached", createdAt: at(1), resetsAt: reset });
      expect((await connection()).quota_resets_at).toEqual(reset);
      await apply({
        type: "quota.reached",
        createdAt: at(2),
        resetsAt: new Date("2026-12-01T18:00:00Z"),
      });
      expect((await connection()).quota_resets_at).toEqual(reset);
    });

    /** The connection was (re)activated at `when`. */
    const resumedAt = (when: Date | null) =>
      prisma.millionsend_connector_auth.update({
        where: { account_id: accountId },
        data: { resumed_at: when },
      });

    it("a deliverability pause pauses the connection and the campaigns being sent (AC-6)", async () => {
      await resumedAt(at(-60));
      await apply({
        type: "deliverability.warning",
        createdAt: at(1),
        metric: "bounce_rate",
        rate: 0.04,
        limit: 0.05,
      });
      let row = await connection();
      expect(row.status).toBe("ACTIVE");
      expect(row.deliverability_alert).toMatchObject({
        kind: "warning",
        metric: "bounce_rate",
      });

      await apply({
        type: "deliverability.paused",
        createdAt: at(2),
        metric: "complaint_rate",
        rate: 0.002,
        limit: 0.001,
      });
      row = await connection();
      expect(row.status).toBe("PAUSED");
      expect(row.paused_reason).toBe("deliverability_paused");
      expect(row.deliverability_alert).toMatchObject({ kind: "paused" });
      const campaign = await prisma.email_campaign.findUniqueOrThrow({
        where: { id: campaignId },
      });
      expect(campaign).toMatchObject({
        status: "PAUSED",
        paused_reason: "connection_paused",
      });

      // An older warning arriving late does not replace it.
      await apply({
        type: "deliverability.warning",
        createdAt: at(0),
        metric: "bounce_rate",
        rate: 0.04,
        limit: 0.05,
      });
      expect((await connection()).deliverability_alert).toMatchObject({
        kind: "paused",
      });
      // Nor does a newer warning, while the pause is active.
      await apply({
        type: "deliverability.warning",
        createdAt: at(10),
        metric: "bounce_rate",
        rate: 0.04,
        limit: 0.05,
      });
      expect((await connection()).deliverability_alert).toMatchObject({
        kind: "paused",
      });
    });

    it("a pause from before the connection was resumed pauses nothing; a newer one does", async () => {
      // A save (a new key) resumes the connection now: T0 is days before.
      expect((await connection()).resumed_at!.getTime()).toBeGreaterThan(
        at(100).getTime(),
      );
      const pause = (seconds: number) =>
        apply({
          type: "deliverability.paused",
          createdAt: at(seconds),
          metric: "complaint_rate",
          rate: 0.002,
          limit: 0.001,
        });
      await pause(2);
      let row = await connection();
      expect(row.status).toBe("ACTIVE");
      expect(row.deliverability_alert).toBeNull();
      expect(
        (
          await prisma.email_campaign.findUniqueOrThrow({
            where: { id: campaignId },
          })
        ).status,
      ).toBe("SENDING");

      // "Testar conexão" found it ACTIVE at at(50): an older pause is stale.
      await resumedAt(at(50));
      await pause(40);
      expect((await connection()).status).toBe("ACTIVE");
      await pause(60);
      row = await connection();
      expect(row.status).toBe("PAUSED");
      expect(row.paused_reason).toBe("deliverability_paused");

      // Once resumed after it, the stored pause is history: a warning replaces it.
      await resumedAt(at(70));
      await prisma.millionsend_connector_auth.update({
        where: { account_id: accountId },
        data: { status: "ACTIVE", paused_reason: null },
      });
      await apply({
        type: "deliverability.warning",
        createdAt: at(80),
        metric: "bounce_rate",
        rate: 0.04,
        limit: 0.05,
      });
      expect((await connection()).deliverability_alert).toMatchObject({
        kind: "warning",
      });
    });

    it("the send loop's late SENT settlement never takes back what a webhook already said", async () => {
      await apply({ type: "email.delivered", createdAt: at(5), emailId });
      await sends.settleInternal(accountId, recipientId, {
        status: "SENT",
        providerEmailId: "em_other",
        email: "changed@x.com",
        at: at(1),
      });
      let row = await recipient();
      expect(row.status).toBe("DELIVERED");
      expect(row.email).toBe(address);
      // Only what was missing is filled.
      expect(row.provider_email_id).toBe(emailId);
      expect(row.sent_at).toEqual(at(1));

      await apply({
        type: "email.bounced",
        createdAt: at(6),
        emailId,
        bounceType: "Transient",
      });
      await sends.settleInternal(accountId, recipientId, {
        status: "SENT",
        providerEmailId: emailId,
        email: address,
        at: at(2),
      });
      row = await recipient();
      expect(row.status).toBe("BOUNCED");
      expect(row.error).toBe("bounce_transient");
      expect(row.sent_at).toEqual(at(1));
    });

    it("a prefetch that arrives before its click keeps that click (and its open) out", async () => {
      await apply({
        type: "email.prefetched",
        createdAt: at(31),
        emailId,
        clickAt: at(30),
      });
      expect((await recipient()).click_retracted_at).toEqual(at(30));
      await apply({
        type: "email.clicked",
        createdAt: at(30),
        emailId,
        clickAt: at(30),
      });
      await apply({
        type: "email.opened",
        createdAt: at(30),
        emailId,
        openAt: new Date(at(30).getTime() - 1),
        openReason: "click",
      });
      let row = await recipient();
      expect(row.clicked_at).toBeNull();
      expect(row.opened_at).toBeNull();

      // Another click, at another time, is a person's.
      await apply({
        type: "email.clicked",
        createdAt: at(90),
        emailId,
        clickAt: at(90),
      });
      row = await recipient();
      expect(row.clicked_at).toEqual(at(90));
      expect(row.opened_by_click).toBe(true);
    });

    it("an earlier open or click arriving later wins, and says whether a click opened it", async () => {
      await apply({
        type: "email.clicked",
        createdAt: at(50),
        emailId,
        clickAt: at(50),
      });
      await apply({
        type: "email.opened",
        createdAt: at(20),
        emailId,
        openAt: at(20),
        openReason: null,
      });
      let row = await recipient();
      expect(row.opened_at).toEqual(at(20));
      expect(row.opened_by_click).toBe(false);

      await apply({
        type: "email.clicked",
        createdAt: at(40),
        emailId,
        clickAt: at(40),
      });
      row = await recipient();
      expect(row.clicked_at).toEqual(at(40));
      // The open at 20 is still the first, and was not a click's.
      expect(row.opened_at).toEqual(at(20));
      expect(row.opened_by_click).toBe(false);

      await apply({
        type: "email.clicked",
        createdAt: at(10),
        emailId,
        clickAt: at(10),
      });
      row = await recipient();
      expect(row.clicked_at).toEqual(at(10));
      expect(row.opened_at).toEqual(new Date(at(10).getTime() - 1));
      expect(row.opened_by_click).toBe(true);
    });

    it("stamps the connection's last event at most every 30 seconds", async () => {
      const first = new Date();
      await apply(
        { type: "email.sent", createdAt: at(1), emailId },
        { receivedAt: first },
      );
      expect((await connection()).last_event_at).toEqual(first);
      await apply(
        { type: "email.delivered", createdAt: at(2), emailId },
        { receivedAt: new Date(first.getTime() + 10_000) },
      );
      expect((await connection()).last_event_at).toEqual(first);
      const later = new Date(first.getTime() + 31_000);
      await apply(
        { type: "email.delivered", createdAt: at(3), emailId },
        { receivedAt: later },
      );
      expect((await connection()).last_event_at).toEqual(later);
    });

    it("purges the deliveries older than the date", async () => {
      await apply(
        { type: "email.sent", createdAt: at(1), emailId },
        { receivedAt: new Date("2026-10-01T00:00:00Z") },
      );
      await apply({ type: "email.delivered", createdAt: at(2), emailId });
      expect(
        await events.purge(new Date("2026-11-01T00:00:00Z")),
      ).toBeGreaterThanOrEqual(1);
      expect(
        await prisma.email_webhook_event.count({
          where: { account_id: accountId },
        }),
      ).toBe(1);
    });

    it("seals the webhook's secret for the account only, and finds it by the connection id", async () => {
      const secret = `whsec_${randomBytes(32).toString("base64")}`;
      await connections.recordWebhook(accountId, {
        id: "wh_1",
        secret,
        at: T0,
      });
      const row = await connection();
      expect(row.webhook_secret_encrypted).not.toContain(secret.slice(6, 20));
      expect(row.webhook_id).toBe("wh_1");
      expect(
        cipher.open(
          `millionsend-webhook:${otherId}`,
          row.webhook_secret_encrypted!,
        ),
      ).toBeNull();
      expect(await connections.findWebhookReceiverInternal(row.id)).toEqual({
        accountId,
        secret,
      });
      expect(await connections.findWebhookReceiverInternal("nope")).toBeNull();

      await connections.recordWebhook(accountId, {
        problem: "provider_unavailable",
      });
      const after = await connection();
      expect(after.webhook_error).toBe("provider_unavailable");
      // A failed re-registration keeps the webhook that still works.
      expect(after.webhook_id).toBe("wh_1");
      expect(await connections.findWebhookReceiverInternal(row.id)).toEqual({
        accountId,
        secret,
      });
    });
  },
);
