import {
  EmailCampaign,
  emptyCampaignCounts,
  type EmailCampaignProps,
} from "@modules/email-marketing/domain/entity/email-campaign.entity";
import { emptyCampaignTally } from "@modules/email-marketing/domain/value-object/email-campaign-metrics";
import {
  EmailConnection,
  type EmailConnectionProps,
} from "@modules/email-marketing/domain/entity/email-connection.entity";
import {
  EmailTemplate,
  type EmailTemplateProps,
} from "@modules/email-marketing/domain/entity/email-template.entity";
import type { ProviderAccount } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";

export const makeEmailConnection = (
  overrides: Partial<EmailConnectionProps> = {},
): EmailConnection =>
  new EmailConnection({
    id: "connection-1",
    accountId: "account-1",
    apiKeyLast4: "3f9a",
    fromName: "Cuidda",
    fromEmail: "contato@cuidda.digital",
    replyTo: null,
    domain: "cuidda.digital",
    providerDomainId: "domain-1",
    domainVerifiedAt: new Date("2026-01-01T12:00:00Z"),
    dailyLimit: 100,
    status: "ACTIVE",
    pausedReason: null,
    quotaResetsAt: null,
    webhookId: "webhook-1",
    webhookRegisteredAt: new Date("2026-01-01T12:00:00Z"),
    webhookError: null,
    lastEventAt: null,
    deliverabilityAlert: null,
    deliverabilityAlertAt: null,
    createdAt: new Date("2026-01-01T12:00:00Z"),
    updatedAt: new Date("2026-01-02T12:00:00Z"),
    ...overrides,
  });

export const makeEmailTemplate = (
  overrides: Partial<EmailTemplateProps> = {},
): EmailTemplate =>
  new EmailTemplate({
    id: "template-1",
    accountId: "account-1",
    name: "Convite",
    subject: "Oi {{primeiro_nome}}",
    preheader: null,
    ctaUrl: "https://cuidda.digital/agenda",
    html: '<p>Oi {{nome}}</p><a href="{{cta_url}}">Agendar</a>',
    campaignCount: 0,
    createdAt: new Date("2026-01-01T12:00:00Z"),
    updatedAt: new Date("2026-01-02T12:00:00Z"),
    ...overrides,
  });

/** A key whose own domain sends, and whose shared one only replies. */
export const makeProviderAccount = (
  overrides: Partial<ProviderAccount> = {},
): ProviderAccount => ({
  dailyLimit: 100,
  sentToday: 3,
  resetsAt: new Date("2026-01-03T00:00:00Z"),
  domains: [
    { id: "domain-1", name: "cuidda.digital", canSendCampaigns: true },
    { id: "domain-2", name: "acme.millionsend.email", canSendCampaigns: false },
  ],
  ...overrides,
});

export const makeEmailCampaign = (
  overrides: Partial<EmailCampaignProps> = {},
): EmailCampaign =>
  new EmailCampaign({
    id: "campaign-1",
    accountId: "account-1",
    name: "Black Friday",
    templateId: "template-1",
    templateName: "Convite",
    templateDeleted: false,
    copy: {
      subject: "Oi {{primeiro_nome}}",
      preheader: null,
      ctaUrl: "https://cuidda.digital/agenda",
      html: "<p>Oi</p>",
    },
    abTest: null,
    status: "SENDING",
    pausedReason: null,
    scheduledAt: null,
    startedAt: new Date("2026-01-02T12:00:00Z"),
    completedAt: null,
    createdAt: new Date("2026-01-01T12:00:00Z"),
    updatedAt: new Date("2026-01-02T12:00:00Z"),
    counts: emptyCampaignCounts(),
    tally: emptyCampaignTally(),
    ...overrides,
  });
