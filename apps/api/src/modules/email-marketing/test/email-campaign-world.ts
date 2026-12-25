import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import type { CreateEmailCampaignDTO } from "@modules/email-marketing/application/dto/email-campaign.dto";
import { CreateEmailCampaignUseCase } from "@modules/email-marketing/application/use-case/campaigns/create-email-campaign.use-case";
import { FakeEmailAudience } from "./fake-email-audience";
import { FakeEmailCampaignProvider } from "./fake-email-campaign-provider";
import { InMemoryEmailCampaignsRepository } from "./in-memory-email-campaigns.repository";
import { InMemoryEmailConnectionsRepository } from "./in-memory-email-connections.repository";
import { InMemoryEmailSuppressionsRepository } from "./in-memory-email-suppressions.repository";
import { InMemoryEmailTemplatesRepository } from "./in-memory-email-templates.repository";
import { FakeEmailSendQueue } from "./fake-email-send-queue";

export const ACCOUNT = "account-1";
/** "Now" of the specs; a schedule an hour later is valid. */
export const NOW = new Date("2026-03-10T12:00:00Z");
export const IN_AN_HOUR = new Date("2026-03-10T13:00:00Z");

/**
 * An account with a connection, a template and contacts, in memory, and a
 * way to make campaigns through the real use case.
 */
export function emailCampaignWorld() {
  const templates = new InMemoryEmailTemplatesRepository();
  const connections = new InMemoryEmailConnectionsRepository();
  const campaigns = new InMemoryEmailCampaignsRepository(
    templates,
    connections,
  );
  const suppressions = new InMemoryEmailSuppressionsRepository();
  const audience = new FakeEmailAudience(suppressions);
  const sendQueue = new FakeEmailSendQueue();
  const provider = new FakeEmailCampaignProvider();
  provider.account = { ...provider.account, sentToday: 0 };
  connections.seed({ accountId: ACCOUNT });
  const template = templates.seed({ accountId: ACCOUNT });
  const create = new CreateEmailCampaignUseCase(
    campaigns,
    templates,
    connections,
    audience,
    sendQueue,
  );

  /** A campaign of the given contacts (all of the account's by default). */
  const campaign = (
    overrides: Partial<CreateEmailCampaignDTO> & { contactIds?: string[] } = {},
    now = NOW,
  ) => {
    const { contactIds, ...dto } = overrides;
    return create.execute(
      ACCOUNT,
      {
        name: "Campanha",
        templateId: template.id,
        audience: contactIds
          ? { kind: "contacts", contactIds }
          : { kind: "filter", tagMatch: "any" },
        action: "draft",
        ...dto,
      } as CreateEmailCampaignDTO,
      SYSTEM_ORIGIN,
      now,
    );
  };

  return {
    templates,
    campaigns,
    connections,
    audience,
    suppressions,
    provider,
    sendQueue,
    template,
    create,
    campaign,
  };
}
