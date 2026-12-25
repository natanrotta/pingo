import {
  ADDS,
  REMOVES,
  SENDS,
  SETS,
} from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import {
  EMAIL_CAMPAIGN_LIMITS,
  EMAIL_SCHEDULE_WINDOW,
  EMAIL_TEMPLATE_LIMITS,
  EMAIL_VARIABLES,
  type EmailMissingVariableDTO,
  type EmailCampaignDetailDTO,
  type EmailCampaignStatus,
  TAG_MATCHES,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ListTagsUseCase } from "@modules/contacts/application/use-case/tags";
import type { EmailAudience } from "@modules/email-marketing/application/dto/email-campaign.dto";
import {
  emailAudienceEmpty,
  emailCampaignInvalidState,
  emailScheduleInvalid,
} from "@modules/email-marketing/application/service/email-errors";
import {
  CancelEmailCampaignUseCase,
  CreateEmailCampaignUseCase,
  GetEmailCampaignUseCase,
  PauseEmailCampaignUseCase,
  PreviewEmailAudienceUseCase,
  ResumeEmailCampaignUseCase,
  ScheduleEmailCampaignUseCase,
  StartEmailCampaignUseCase,
} from "@modules/email-marketing/application/use-case/campaigns";
import {
  CreateEmailTemplateUseCase,
  DeleteEmailTemplateUseCase,
  GetEmailTemplateUseCase,
  SendTestEmailTemplateUseCase,
  UpdateEmailTemplateUseCase,
} from "@modules/email-marketing/application/use-case/templates";
import { scheduleRefusal } from "@modules/email-marketing/domain/value-object/email-schedule";
import {
  EmailCampaignArgsSchema,
  EmailCampaignsCreateArgsSchema,
  EmailCampaignsScheduleArgsSchema,
  EmailTemplateArgsSchema,
  EmailTemplatesCreateArgsSchema,
  EmailTemplatesUpdateArgsSchema,
} from "@modules/public-api/application/dto/mcp-channels-tool.dto";
import type { Translate } from "@modules/public-api/application/service/account-language.service";
import {
  campaignSummary,
  templateSummary,
} from "@modules/public-api/application/service/email-tools.service";
import type { IUserRepository } from "@modules/user/domain/repository/user-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { bodyOf, fields, text } from "./action-body";
import {
  type ActionContext,
  type ActionPlan,
  type AgentAction,
  defineAction,
} from "./agent-action";

const CAMPAIGN_ID = {
  type: "string",
  description: "From email_campaigns_list.",
};
const TEMPLATE_ID = {
  type: "string",
  description: "From email_templates_list.",
};
/** How a template says who it goes to. */
const VARIABLES = `Variables: ${EMAIL_VARIABLES.map((name) => `{{${name}}}`).join(", ")}, each with an optional fallback for who has none, as in {{contato.primeiro_nome | "cliente"}}; any other {{…}} is refused.`;
const TEMPLATE_FIELDS = {
  name: { type: "string", maxLength: EMAIL_TEMPLATE_LIMITS.name },
  subject: {
    type: "string",
    maxLength: EMAIL_TEMPLATE_LIMITS.subject,
    description: `One line. ${VARIABLES}`,
  },
  html: {
    type: "string",
    description: `The whole e-mail, up to 512 KB. It is sanitized when saved (scripts and the like are removed) and sent with the contact's data. The unsubscribe footer is added at send time. ${VARIABLES}`,
  },
};
const IDS = { type: "array", items: { type: "string" } };

/** How much of a template's text an approval shows. */
const EXCERPT_LENGTH = 600;

/** The words of an e-mail, for a person to recognize it: no markup. */
function excerptOf(html: string): string {
  const words = html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/giu, " ")
    .replace(/<[^>]*>/gu, " ")
    .replace(/&nbsp;/giu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return words.length > EXCERPT_LENGTH
    ? `${words.slice(0, EXCERPT_LENGTH)}…`
    : words;
}

/** "contato.nome (3), contato.telefone (12, sem reserva)": who approves sees
 *  what some recipients get without. */
const missingText = (
  missing: readonly EmailMissingVariableDTO[],
  t: Translate,
): string | null =>
  missing.length === 0
    ? null
    : missing
        .map(({ variable, count, hasFallback }) =>
          t(hasFallback ? "email.missing.fallback" : "email.missing.blank", {
            variable,
            count,
          }),
        )
        .join("; ");

/** The account's campaign, in one of the statuses the call needs: 404 when it
 *  is not the account's, 409 when it moved on (a campaign someone already
 *  sent, paused or canceled is not what was asked, or approved). */
async function campaignIn(
  accountId: string,
  id: string,
  statuses: readonly EmailCampaignStatus[],
): Promise<EmailCampaignDetailDTO> {
  const campaign = await container
    .resolve(GetEmailCampaignUseCase)
    .execute(accountId, id);
  if (!statuses.includes(campaign.status)) {
    throw emailCampaignInvalidState(campaign.status);
  }
  return campaign;
}

const templateOf = (accountId: string, id: string) =>
  container.resolve(GetEmailTemplateUseCase).execute(accountId, id);

/** Who an audience is, in words: the filter as the person would say it. */
async function audienceText(
  accountId: string,
  audience: EmailAudience,
  t: Translate,
): Promise<string> {
  if (audience.kind === "contacts") {
    return t("email.audience.picked", { count: audience.contactIds.length });
  }
  const parts: string[] = [];
  if (audience.search) {
    parts.push(t("email.audience.search", { search: audience.search }));
  }
  if (audience.tagIds?.length) {
    const wanted = new Set(audience.tagIds);
    const labels = (await container.resolve(ListTagsUseCase).execute(accountId))
      .filter(({ id }) => wanted.has(id))
      .map(({ label }) => label);
    parts.push(
      t(`email.audience.tags.${audience.tagMatch}`, {
        tags: labels.join(", "),
      }),
    );
  }
  if (audience.campaigns) parts.push(t("email.audience.campaigns"));
  return parts.length > 0 ? parts.join("; ") : t("email.audience.everyone");
}

/** What a campaign is, for who reads its line or approves it. */
async function campaignFields(
  campaign: EmailCampaignDetailDTO,
  { accountId, t }: ActionContext,
  extra: [label: string, value: string | null | undefined][] = [],
) {
  // A draft copies its template only when it leaves: its subject is there.
  const subject =
    campaign.subject ??
    (campaign.templateDeleted
      ? null
      : (await templateOf(accountId, campaign.templateId)).subject);
  return fields(
    [t("email.field.campaign"), campaign.name],
    [t("email.field.template"), campaign.templateName],
    [t("email.field.subject"), subject],
    [t("email.field.status"), t(`email.status.${campaign.status}`)],
    [
      t("email.field.recipients"),
      t("email.recipients", { count: campaign.counts.total }),
    ],
    ...extra,
  );
}

const SENDABLE = ["DRAFT", "SCHEDULED"] as const;

/** `email_campaigns_start` and `email_campaigns_schedule`: the campaign must
 *  still wait to be sent and have someone to go to. */
async function sendPlan(
  campaignId: string,
  scheduledAt: Date | null,
  context: ActionContext,
): Promise<ActionPlan> {
  const { accountId, t } = context;
  const campaign = await campaignIn(accountId, campaignId, SENDABLE);
  if (campaign.counts.total === 0) throw emailAudienceEmpty();
  if (scheduledAt) {
    const refusal = scheduleRefusal(scheduledAt, new Date());
    if (refusal) throw emailScheduleInvalid(refusal);
  }
  const recipients = t("email.recipients", { count: campaign.counts.total });
  const when = scheduledAt
    ? t("email.at", { when: scheduledAt })
    : t("email.now");
  return {
    kind: "send_campaign",
    title: t(scheduledAt ? "email.title.schedule" : "email.title.start"),
    summary: t("email.summary.send", { name: campaign.name, recipients, when }),
    target: { type: "campaign", label: campaign.name },
    campaignId,
    body: bodyOf(
      await campaignFields(campaign, context, [
        [t("email.field.when"), when],
        [
          t("email.field.estimate"),
          campaign.estimatedDays === null
            ? null
            : t("email.days", { count: campaign.estimatedDays }),
        ],
        [t("email.field.missing"), missingText(campaign.missingVariables, t)],
      ]),
    ),
  };
}

/** Pause, resume and cancel: one campaign, in a status that allows it. */
async function statusPlan(
  action: "pause" | "resume" | "cancel",
  campaignId: string,
  statuses: readonly EmailCampaignStatus[],
  context: ActionContext,
): Promise<ActionPlan> {
  const { t } = context;
  const campaign = await campaignIn(context.accountId, campaignId, statuses);
  return {
    kind: action === "cancel" ? "cancel_campaign" : "pause_campaign",
    title: t(`email.title.${action}`),
    summary: campaign.name,
    target: { type: "campaign", label: campaign.name },
    campaignId,
    body: bodyOf(
      await campaignFields(campaign, context, [
        [t("email.field.sent"), String(campaign.metrics.sent)],
        [
          t("email.field.notSent"),
          String(campaign.counts.QUEUED + campaign.counts.SENDING),
        ],
      ]),
    ),
  };
}

const CANCELABLE = ["DRAFT", "SCHEDULED", "SENDING", "PAUSED"] as const;

/** E-mail campaigns and templates. The connection (the provider's key, the
 *  sender, the daily limit) is not an agent's to read or change. */
export const EMAIL_ACTIONS: readonly AgentAction[] = [
  defineAction({
    name: "email_campaigns_create",
    hints: ADDS,
    title: "Create an e-mail campaign (draft)",
    description: `Creates an e-mail campaign as a draft: a template (from email_templates_list) and an audience. Nothing is sent: email_campaigns_start sends it and email_campaigns_schedule schedules it. The audience is either contacts picked one by one ({kind: "contacts", contactIds}, up to ${EMAIL_CAMPAIGN_LIMITS.maxContactIds}) or every contact that matches a filter of the contacts list ({kind: "filter", search, tagIds, tagMatch}; with no filter, every contact). It is saved now, up to ${EMAIL_CAMPAIGN_LIMITS.maxRecipients} recipients: contacts without an e-mail or unsubscribed are left out. An account keeps at most ${EMAIL_CAMPAIGN_LIMITS.maxOpenCampaigns} campaigns open.`,
    properties: {
      name: { type: "string", maxLength: EMAIL_CAMPAIGN_LIMITS.name },
      templateId: TEMPLATE_ID,
      audience: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["contacts", "filter"] },
          contactIds: { ...IDS, description: "With kind contacts." },
          search: {
            type: "string",
            description: "With kind filter: part of a name, e-mail or phone.",
          },
          tagIds: { ...IDS, description: "With kind filter, from tags_list." },
          tagMatch: {
            type: "string",
            enum: [...TAG_MATCHES],
            description: "any (default): one of the tags; all: every one.",
          },
          campaigns: {
            type: "object",
            description:
              "With kind filter: contacts that were (participated) or were not (notParticipated) in these e-mail campaigns, or that opened or clicked every one of them.",
            properties: {
              participated: IDS,
              notParticipated: IDS,
              opened: IDS,
              clicked: IDS,
            },
            additionalProperties: false,
          },
        },
        required: ["kind"],
        additionalProperties: false,
      },
    },
    required: ["name", "templateId", "audience"],
    args: EmailCampaignsCreateArgsSchema,
    plan: async ({ name, templateId, audience }, { accountId, t }) => {
      const [template, preview, who] = await Promise.all([
        templateOf(accountId, templateId),
        container
          .resolve(PreviewEmailAudienceUseCase)
          .execute(accountId, { audience, templateId }),
        audienceText(accountId, audience, t),
      ]);
      const recipients = t("email.recipients", { count: preview.recipients });
      const leftOut = preview.withoutEmail + preview.unsubscribed;
      return {
        kind: "create_campaign",
        title: t("email.title.create"),
        summary: t("email.summary.create", { name, recipients }),
        target: { type: "campaign", label: name },
        body: bodyOf(
          fields(
            [t("email.field.campaign"), name],
            [t("email.field.template"), template.name],
            [t("email.field.subject"), template.subject],
            [t("email.field.audience"), who],
            [t("email.field.recipients"), recipients],
            [
              t("email.field.leftOut"),
              leftOut > 0
                ? t("email.leftOut", {
                    withoutEmail: preview.withoutEmail,
                    unsubscribed: preview.unsubscribed,
                  })
                : null,
            ],
            [
              t("email.field.missing"),
              missingText(preview.missingVariables, t),
            ],
          ),
        ),
      };
    },
    execute: async (args, { accountId, origin }) =>
      campaignSummary(
        await container
          .resolve(CreateEmailCampaignUseCase)
          .execute(accountId, { ...args, action: "draft" }, origin),
      ),
  }),

  defineAction({
    name: "email_campaigns_start",
    hints: { ...SETS, openWorld: true },
    title: "Send an e-mail campaign now",
    description:
      "Starts sending a draft or a scheduled campaign now, to the recipients saved in it, within the account's daily quota (a large one takes days: see estimatedDays in email_campaigns_get). It cannot be unsent: email_campaigns_pause stops what is left. Refused when the campaign has no recipient or the account has no e-mail connection.",
    properties: { campaignId: CAMPAIGN_ID },
    required: ["campaignId"],
    args: EmailCampaignArgsSchema,
    plan: ({ campaignId }, context) => sendPlan(campaignId, null, context),
    execute: async ({ campaignId }, { accountId, origin }) =>
      campaignSummary(
        await container
          .resolve(StartEmailCampaignUseCase)
          .execute(accountId, campaignId, origin),
      ),
  }),

  defineAction({
    name: "email_campaigns_schedule",
    hints: { ...SETS, openWorld: true },
    title: "Schedule an e-mail campaign",
    description: `Schedules a draft, or moves a scheduled campaign to another time: ${EMAIL_SCHEDULE_WINDOW.minMinutes} minutes to ${EMAIL_SCHEDULE_WINDOW.maxDays} days ahead. scheduledAt is an ISO 8601 instant with its offset (2027-01-10T09:00:00-03:00). If it waits for an approval past that time, it fails and has to be asked again.`,
    properties: {
      campaignId: CAMPAIGN_ID,
      scheduledAt: { type: "string", format: "date-time" },
    },
    required: ["campaignId", "scheduledAt"],
    args: EmailCampaignsScheduleArgsSchema,
    plan: ({ campaignId, scheduledAt }, context) =>
      sendPlan(campaignId, scheduledAt, context),
    execute: async ({ campaignId, scheduledAt }, { accountId }) =>
      campaignSummary(
        await container
          .resolve(ScheduleEmailCampaignUseCase)
          .execute(accountId, campaignId, scheduledAt),
      ),
  }),

  defineAction({
    name: "email_campaigns_pause",
    hints: SETS,
    title: "Pause an e-mail campaign",
    description:
      "Pauses a campaign that is being sent (SENDING): what was not sent waits. email_campaigns_resume continues it.",
    properties: { campaignId: CAMPAIGN_ID },
    required: ["campaignId"],
    args: EmailCampaignArgsSchema,
    plan: ({ campaignId }, context) =>
      statusPlan("pause", campaignId, ["SENDING"], context),
    execute: async ({ campaignId }, { accountId, origin }) =>
      campaignSummary(
        await container
          .resolve(PauseEmailCampaignUseCase)
          .execute(accountId, campaignId, origin),
      ),
  }),

  defineAction({
    name: "email_campaigns_resume",
    hints: { ...SETS, openWorld: true },
    title: "Resume an e-mail campaign",
    description:
      "Sends a paused campaign (PAUSED) again from where it stopped. pausedReason in email_campaigns_get says why it stopped: one the connection paused stops again until the user fixes the connection.",
    properties: { campaignId: CAMPAIGN_ID },
    required: ["campaignId"],
    args: EmailCampaignArgsSchema,
    plan: ({ campaignId }, context) =>
      statusPlan("resume", campaignId, ["PAUSED"], context),
    execute: async ({ campaignId }, { accountId, origin }) =>
      campaignSummary(
        await container
          .resolve(ResumeEmailCampaignUseCase)
          .execute(accountId, campaignId, origin),
      ),
  }),

  defineAction({
    name: "email_campaigns_cancel",
    hints: REMOVES,
    title: "Cancel an e-mail campaign",
    description:
      "Cancels a campaign for good (a draft, a scheduled, a sending or a paused one): what was not sent never is, and it cannot be resumed. To stop for a while, use email_campaigns_pause.",
    properties: { campaignId: CAMPAIGN_ID },
    required: ["campaignId"],
    args: EmailCampaignArgsSchema,
    plan: ({ campaignId }, context) =>
      statusPlan("cancel", campaignId, CANCELABLE, context),
    execute: async ({ campaignId }, { accountId }) =>
      campaignSummary(
        await container
          .resolve(CancelEmailCampaignUseCase)
          .execute(accountId, campaignId),
      ),
  }),

  defineAction({
    name: "email_templates_send_test",
    hints: SENDS,
    title: "Send a test e-mail",
    description:
      "Sends a template, as a campaign would send it, to the e-mail of the account's own user and to nobody else, for the user to see it in an inbox. You cannot choose the address. It needs the account's e-mail connection and counts in the day's quota.",
    properties: { templateId: TEMPLATE_ID },
    required: ["templateId"],
    args: EmailTemplateArgsSchema,
    plan: async ({ templateId }, { accountId, t }) => {
      const template = await templateOf(accountId, templateId);
      return {
        kind: "send_test",
        title: t("email.title.sendTest"),
        summary: template.name,
        target: { type: "template", label: template.name },
        body: bodyOf(
          fields(
            [t("email.field.template"), template.name],
            [t("email.field.subject"), template.subject],
          ),
          text(t("email.testNote")),
        ),
      };
    },
    execute: async ({ templateId }, { accountId }) => {
      const userId = await container
        .resolve<IUserRepository>(DI_TOKENS.UserRepository)
        .findAccountUserId(accountId);
      if (!userId) {
        throw new NotFoundError(
          "User not found",
          undefined,
          ErrorCodes.USER_NOT_FOUND,
        );
      }
      await container
        .resolve(SendTestEmailTemplateUseCase)
        .execute({ accountId, userId, templateId });
      // Where it went is the user's own address: not the agent's to read.
      return { sent: true };
    },
  }),

  defineAction({
    name: "email_templates_create",
    hints: ADDS,
    title: "Create an e-mail template",
    description:
      "Creates an e-mail template: a name, a one-line subject and the HTML. A campaign sends it to each contact with its own data where the variables are.",
    properties: TEMPLATE_FIELDS,
    required: ["name", "subject", "html"],
    args: EmailTemplatesCreateArgsSchema,
    plan: async ({ name, subject, html }, { t }) => ({
      kind: "create_template",
      title: t("email.title.createTemplate"),
      summary: name,
      target: { type: "template", label: name },
      body: bodyOf(
        fields(
          [t("email.field.template"), name],
          [t("email.field.subject"), subject],
        ),
        text(excerptOf(html)),
      ),
    }),
    execute: async (args, { accountId }) =>
      templateSummary(
        await container
          .resolve(CreateEmailTemplateUseCase)
          .execute({ ...args, accountId }),
      ),
  }),

  defineAction({
    name: "email_templates_update",
    hints: SETS,
    title: "Edit an e-mail template",
    description:
      "Changes a template's name, subject or HTML; what is not sent stays, and html replaces the whole e-mail. Drafts made with it send the new version; a campaign already scheduled or started keeps the copy it took.",
    properties: { templateId: TEMPLATE_ID, ...TEMPLATE_FIELDS },
    required: ["templateId"],
    args: EmailTemplatesUpdateArgsSchema,
    plan: async ({ templateId, name, subject, html }, { accountId, t }) => {
      const template = await templateOf(accountId, templateId);
      const change = (
        before: string,
        after: string | undefined,
      ): string | undefined =>
        after === undefined ? undefined : `${before} → ${after}`;
      return {
        kind: "create_template",
        title: t("email.title.updateTemplate"),
        summary: template.name,
        target: { type: "template", label: template.name },
        body: bodyOf(
          fields(
            [t("email.field.template"), change(template.name, name)],
            [t("email.field.subject"), change(template.subject, subject)],
            [
              t("email.field.content"),
              html === undefined ? undefined : t("email.contentReplaced"),
            ],
            [
              t("email.field.usedBy"),
              t("email.campaigns", { count: template.campaignCount }),
            ],
          ),
          text(html === undefined ? null : excerptOf(html)),
        ),
      };
    },
    execute: async ({ templateId, ...changes }, { accountId }) =>
      templateSummary(
        await container
          .resolve(UpdateEmailTemplateUseCase)
          .execute({ ...changes, accountId, id: templateId }),
      ),
  }),

  defineAction({
    name: "email_templates_delete",
    hints: REMOVES,
    title: "Delete an e-mail template",
    description:
      "Deletes a template for good. Campaigns already scheduled or started keep their own copy; a draft made with it can no longer be sent.",
    properties: { templateId: TEMPLATE_ID },
    required: ["templateId"],
    args: EmailTemplateArgsSchema,
    plan: async ({ templateId }, { accountId, t }) => {
      const template = await templateOf(accountId, templateId);
      return {
        kind: "delete_template",
        title: t("email.title.deleteTemplate"),
        summary: template.name,
        target: { type: "template", label: template.name },
        body: bodyOf(
          fields(
            [t("email.field.template"), template.name],
            [t("email.field.subject"), template.subject],
            [
              t("email.field.usedBy"),
              t("email.campaigns", { count: template.campaignCount }),
            ],
          ),
        ),
      };
    },
    execute: async ({ templateId }, { accountId }) => {
      await container
        .resolve(DeleteEmailTemplateUseCase)
        .execute(accountId, templateId);
      return { deleted: true, id: templateId };
    },
  }),
];
