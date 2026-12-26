import {
  emailCampaignsGetOutput,
  emailCampaignsListOutput,
  emailTemplatesListOutput,
} from "./report-outputs";
import { READS } from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import {
  EMAIL_CAMPAIGN_STATUSES,
  EMAIL_RECIPIENT_EVENT_TYPES,
  EMAIL_RECIPIENT_STATUSES,
  type EmailCampaignDTO,
  type EmailTemplateDTO,
  emailVariablesOf,
} from "@pingo/shared-types";
import {
  GetEmailCampaignUseCase,
  GetEmailQuotaUseCase,
  ListEmailCampaignRecipientsUseCase,
  ListEmailCampaignsUseCase,
} from "@modules/email-marketing/application/use-case/campaigns";
import { ListEmailTemplatesUseCase } from "@modules/email-marketing/application/use-case/templates";
import {
  EmailCampaignsGetArgsSchema,
  EmailCampaignsListArgsSchema,
  NoArgsSchema,
} from "@modules/public-api/application/dto/mcp-channels-tool.dto";
import { readTool } from "./read-tool.builder";
import { untrusted } from "./tool-answer";
import type { WhatsAppTool } from "./whatsapp-tools.service";

/** A campaign in a list or in the answer of a write: what it is, where it is
 *  and its main numbers. `email_campaigns_get` has the rest. */
export const campaignSummary = (campaign: EmailCampaignDTO) => ({
  id: campaign.id,
  name: campaign.name,
  templateId: campaign.templateId,
  templateName: campaign.templateName,
  subject: campaign.subject,
  status: campaign.status,
  pausedReason: campaign.pausedReason,
  scheduledAt: campaign.scheduledAt,
  startedAt: campaign.startedAt,
  completedAt: campaign.completedAt,
  recipients: campaign.counts.total,
  sent: campaign.metrics.sent,
  delivered: campaign.metrics.delivered,
  opened: campaign.metrics.opened,
  clicked: campaign.metrics.clicked,
  bounced: campaign.metrics.bounced,
  unsubscribed: campaign.metrics.unsubscribed,
});

/** A template without its HTML, which can be half a megabyte. */
export const templateSummary = (template: EmailTemplateDTO) => ({
  id: template.id,
  name: template.name,
  subject: template.subject,
  variables: emailVariablesOf(template),
  campaignCount: template.campaignCount,
  updatedAt: template.updatedAt,
});

/**
 * What an agent reads of the e-mail marketing: campaigns, their recipients,
 * the day's quota and the templates. Nothing of the connection (the provider's
 * key, the sender, its domain) is read here or anywhere in the MCP.
 */
export const EMAIL_TOOLS: WhatsAppTool[] = [
  readTool({
    name: "email_campaigns_list",
    hints: READS,
    output: emailCampaignsListOutput,
    title: "List e-mail campaigns",
    description:
      "Lists the account's e-mail campaigns, newest first (up to 200), with their status (DRAFT, SCHEDULED, SENDING, PAUSED, COMPLETED, CANCELED), how many recipients each has and its main numbers. Filter by status. email_campaigns_get has every number of one campaign.",
    properties: {
      status: { type: "string", enum: [...EMAIL_CAMPAIGN_STATUSES] },
    },
    args: EmailCampaignsListArgsSchema,
    run: async (filter, { access }) =>
      untrusted(
        (
          await container
            .resolve(ListEmailCampaignsUseCase)
            .execute(access.accountId, filter)
        ).map(campaignSummary),
      ),
  }),

  readTool({
    name: "email_campaigns_get",
    hints: READS,
    output: emailCampaignsGetOutput,
    title: "One e-mail campaign",
    description:
      "One campaign with its recipients by status (counts), what they did (metrics: delivered, opened, clicked, bounced, unsubscribed and the rates), how many days the rest takes (estimatedDays) and the account's quota of the day (sentToday, dailyLimit, remaining, resetsAt). Pass recipients (an object, {} for the first page) to also get a page of who the campaign goes to, filtered by status, by event (who it happened to, each with how many times and when), or by a piece of the e-mail or name; pass its nextCursor back as recipients.cursor.",
    properties: {
      campaignId: { type: "string", description: "From email_campaigns_list." },
      recipients: {
        type: "object",
        properties: {
          status: { type: "string", enum: [...EMAIL_RECIPIENT_STATUSES] },
          event: { type: "string", enum: [...EMAIL_RECIPIENT_EVENT_TYPES] },
          search: { type: "string" },
          cursor: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: 100 },
        },
        additionalProperties: false,
      },
    },
    required: ["campaignId"],
    args: EmailCampaignsGetArgsSchema,
    run: async ({ campaignId, recipients }, { access: { accountId } }) => {
      const [campaign, quota, page] = await Promise.all([
        container
          .resolve(GetEmailCampaignUseCase)
          .execute(accountId, campaignId),
        container.resolve(GetEmailQuotaUseCase).execute(accountId),
        recipients
          ? container
              .resolve(ListEmailCampaignRecipientsUseCase)
              .execute(accountId, campaignId, recipients)
          : null,
      ]);
      return untrusted({
        campaign,
        quota,
        ...(page
          ? { recipients: page.recipients, nextCursor: page.nextCursor }
          : {}),
      });
    },
  }),

  readTool({
    name: "email_templates_list",
    hints: READS,
    output: emailTemplatesListOutput,
    title: "List e-mail templates",
    description:
      "Lists the account's e-mail templates, the most recently edited first: name, subject, how many campaigns use each and the variables it fills with the contact's data. A campaign that already started keeps its own copy.",
    properties: {},
    args: NoArgsSchema,
    run: async (_args, { access }) =>
      untrusted(
        (
          await container
            .resolve(ListEmailTemplatesUseCase)
            .execute(access.accountId)
        ).map(templateSummary),
      ),
  }),
];
