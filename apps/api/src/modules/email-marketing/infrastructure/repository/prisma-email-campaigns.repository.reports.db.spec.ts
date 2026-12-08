import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import type { CreateEmailCampaignData } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import { noTestDatabase } from "@test/database";
import { PrismaEmailCampaignsRepository } from "./prisma-email-campaigns.repository";
import { PrismaEmailTemplatesRepository } from "./prisma-email-templates.repository";

describe.skipIf(noTestDatabase)(
  "Prisma e-mail campaigns: the ones of a period (Postgres)",
  () => {
    const campaigns = new PrismaEmailCampaignsRepository();
    const templates = new PrismaEmailTemplatesRepository();
    let accountId: string;
    let otherId: string;

    const day = (n: number) => new Date(Date.UTC(2026, 2, n, 12));
    const period = { from: day(1), to: day(31) };

    const started = async (
      account: string,
      name: string,
      startedAt: Date | null,
      recipients = 0,
    ) => {
      const template = await templates.create(account, {
        name: `T ${randomUUID()}`,
        subject: "Oi",
        html: "<p>Oi</p>",
      });
      const people = [];
      for (let i = 0; i < recipients; i++) {
        const email = `p-${randomUUID().slice(0, 8)}@x.com`;
        const contact = await prisma.contact.create({
          data: { account_id: account, source: "MANUAL", name: "Ana", email },
        });
        people.push({ contactId: contact.id, email });
      }
      const data: CreateEmailCampaignData = {
        name,
        templateId: template.id,
        status: startedAt ? "SENDING" : "DRAFT",
        copy: startedAt ? { subject: "Oi", html: "<p>Oi</p>" } : null,
        scheduledAt: null,
        startedAt,
        recipients: people,
      };
      return campaigns.create(account, data);
    };

    beforeEach(async () => {
      accountId = (await prisma.account.create({ data: { name: "campaigns" } }))
        .id;
      otherId = (await prisma.account.create({ data: { name: "other" } })).id;
    });

    afterEach(async () => {
      await prisma.account.deleteMany({
        where: { id: { in: [accountId, otherId] } },
      });
    });

    it("lists the campaigns started in the period, the newest start first, with their numbers", async () => {
      const first = await started(accountId, "Primeira", day(5), 2);
      await started(accountId, "Segunda", day(9));
      await started(accountId, "Rascunho", null);
      await started(accountId, "Antes", new Date(Date.UTC(2026, 1, 20)));
      await started(accountId, "Depois", day(31));
      await started(otherId, "Outra conta", day(6));
      await prisma.email_campaign_recipient.updateMany({
        where: { campaign_id: first.id },
        data: { status: "DELIVERED", sent_at: day(5), delivered_at: day(5) },
      });

      const found = await campaigns.listStartedBetween(accountId, period, 10);

      expect(found.map((campaign) => campaign.toJSON().name)).toEqual([
        "Segunda",
        "Primeira",
      ]);
      expect(found[1]?.toJSON().metrics).toMatchObject({
        audience: 2,
        sent: 2,
        delivered: 2,
      });
      expect(
        await campaigns.listStartedBetween(accountId, period, 1),
      ).toHaveLength(1);
    });
  },
);
