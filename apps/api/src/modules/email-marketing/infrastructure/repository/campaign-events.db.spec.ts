import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import {
  type ChangeOrigin,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import type { CreateEmailCampaignData } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import { noTestDatabase } from "@test/database";
import { PrismaEmailCampaignsRepository } from "./prisma-email-campaigns.repository";
import { PrismaEmailSendsRepository } from "./prisma-email-sends.repository";
import { PrismaEmailTemplatesRepository } from "./prisma-email-templates.repository";

const copy = { subject: "Oi", html: "<p>Oi</p>" };
const NOW = new Date("2026-12-01T12:00:00Z");

describe.skipIf(noTestDatabase)("what a campaign tells the account", () => {
  const campaigns = new PrismaEmailCampaignsRepository();
  const sends = new PrismaEmailSendsRepository();
  const templates = new PrismaEmailTemplatesRepository();
  let accountId: string;
  let templateId: string;
  let userId: string;
  let origin: ChangeOrigin;
  let contactId: string;

  const make = (data: Partial<CreateEmailCampaignData> = {}) =>
    campaigns.create(accountId, {
      name: "Dezembro",
      templateId,
      status: "DRAFT",
      copy,
      scheduledAt: null,
      startedAt: null,
      recipients: [{ contactId, email: "ana@x.com" }],
      origin,
      ...data,
    });

  const told = async () =>
    (
      await prisma.account_event.findMany({
        where: { account_id: accountId },
        orderBy: { ordinal: "asc" },
      })
    ).map(({ type, payload, campaign_id, actor_user_id }) => ({
      type,
      payload,
      campaign_id,
      actor_user_id,
    }));

  beforeEach(async () => {
    accountId = (
      await prisma.account.create({
        data: {
          name: "campaigns",
        },
      })
    ).id;
    templateId = (await templates.create(accountId, { name: "T", ...copy })).id;
    userId = (
      await prisma.user.create({
        data: {
          name: "Bia",
          email: `${randomUUID()}@x.com`,
          account_id: accountId,
          memberships: { create: { account_id: accountId, role: "ADMIN" } },
        },
      })
    ).id;
    origin = userOrigin(userId);
    contactId = (
      await prisma.contact.create({
        data: { account_id: accountId, source: "MANUAL", name: "Ana" },
      })
    ).id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({ where: { id: accountId } });
  });

  it("tells who started, paused and resumed it", async () => {
    const { id } = await make();
    expect(await told()).toEqual([]);
    await campaigns.transition(accountId, id, {
      from: ["DRAFT"],
      to: "SENDING",
      startedAt: NOW,
      origin,
    });
    const pause = {
      from: ["SENDING" as const],
      to: "PAUSED" as const,
      pausedReason: "user" as const,
      origin,
    };
    await campaigns.transition(accountId, id, pause);
    // The second finds it paused: nothing happened.
    expect(await campaigns.transition(accountId, id, pause)).toBe(false);
    await campaigns.transition(accountId, id, {
      from: ["PAUSED"],
      to: "SENDING",
      pausedReason: null,
      origin,
    });
    const by = {
      campaign_id: id,
      actor_user_id: userId,
    };
    expect(await told()).toEqual([
      {
        ...by,
        type: "email_campaign.started",
        payload: { campaignName: "Dezembro", resumed: false },
      },
      {
        ...by,
        type: "email_campaign.paused",
        payload: { campaignName: "Dezembro", reason: "user" },
      },
      {
        ...by,
        type: "email_campaign.started",
        payload: { campaignName: "Dezembro", resumed: true },
      },
    ]);
  });

  it("tells once what Pingo does: a schedule's start, a stop, the end", async () => {
    const { id } = await make({ status: "SCHEDULED", scheduledAt: NOW });
    expect(await sends.startDueInternal(id, NOW)).toBe(accountId);
    expect(await sends.startDueInternal(id, NOW)).toBeNull();
    await sends.pauseSendingInternal(accountId, "connection_paused");
    await campaigns.transition(accountId, id, {
      from: ["PAUSED"],
      to: "SENDING",
      pausedReason: null,
    });
    expect(await sends.completeFinishedInternal(accountId, NOW)).toBe(0);
    const [recipient] = await sends.claimableInternal(accountId, 1);
    await sends.markSendingInternal(accountId, recipient!.id);
    await sends.settleInternal(accountId, recipient!.id, {
      status: "SENT",
      providerEmailId: `em_${randomUUID()}`,
      email: "ana@x.com",
      at: NOW,
    });
    expect(await sends.completeFinishedInternal(accountId, NOW)).toBe(1);
    expect((await told()).map(({ type }) => type)).toEqual([
      "email_campaign.started",
      "email_campaign.paused",
      "email_campaign.started",
      "email_campaign.completed",
    ]);
    expect(
      (await campaigns.listByContact(accountId, contactId, 5))[0]?.events,
    ).toEqual([
      {
        type: "SENT",
        count: 1,
        firstAt: NOW.toISOString(),
        lastAt: NOW.toISOString(),
      },
    ]);

    // A first click on the link to unsubscribe counts; another changes nothing.
    await sends.markUnsubscribedInternal(accountId, recipient!.id, NOW);
    await sends.markUnsubscribedInternal(accountId, recipient!.id, new Date());
    expect((await told()).slice(4)).toEqual([
      expect.objectContaining({
        type: "email.unsubscribed",
        payload: { recipientId: recipient!.id, campaignName: "Dezembro" },
      }),
    ]);
  });

  it("tells of one created already sending, and of those a disconnection stops", async () => {
    await make({ status: "SENDING", startedAt: NOW });
    await campaigns.pauseAll(accountId, ["SENDING"], "disconnected", origin);
    expect(
      (await told()).map(({ type, actor_user_id }) => [type, actor_user_id]),
    ).toEqual([
      ["email_campaign.started", userId],
      ["email_campaign.paused", userId],
    ]);
  });
});
