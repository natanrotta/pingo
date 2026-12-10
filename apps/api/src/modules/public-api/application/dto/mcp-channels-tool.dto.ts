import { z } from "zod";
import { EMAIL_CAMPAIGN_LIMITS } from "@pingo/shared-types";
import { UpdateDeviceWebhooksDTOSchema } from "@modules/devices/application/dto/device.dto";
import {
  EmailAudienceSchema,
  ListEmailCampaignsQuerySchema,
  ListEmailRecipientsQuerySchema,
} from "@modules/email-marketing/application/dto/email-campaign.dto";
import { CreateEmailTemplateDTOSchema } from "@modules/email-marketing/application/dto/email-template.dto";
import {
  ListAccountTemplatesQuerySchema,
  SyncAccountTemplatesDTOSchema,
} from "@modules/whatsapp-official/application/dto/template.dto";

// The arguments of the MCP tools of e-mail marketing and of the channels.
// Each one is the dashboard's own schema, so a tool refuses what a route does.

const id = z.string().uuid();

export const NoArgsSchema = z.object({}).strict();

// ── E-mail campaigns ──────────────────────────────────────────────────────

/** Always a draft: sending and scheduling are actions of their own. */
export const EmailCampaignsCreateArgsSchema = z
  .object({
    name: z.string().trim().min(1).max(EMAIL_CAMPAIGN_LIMITS.name),
    templateId: id,
    audience: EmailAudienceSchema,
  })
  .strict();

export const EmailCampaignArgsSchema = z.object({ campaignId: id }).strict();

export const EmailCampaignsScheduleArgsSchema = z
  .object({
    campaignId: id,
    /** An ISO 8601 instant, with its offset. */
    scheduledAt: z
      .string()
      .datetime({ offset: true })
      .transform((value) => new Date(value)),
  })
  .strict();

export const EmailCampaignsListArgsSchema = ListEmailCampaignsQuerySchema;

/** `recipients` asks for a page of them too. */
export const EmailCampaignsGetArgsSchema = z
  .object({
    campaignId: id,
    recipients: ListEmailRecipientsQuerySchema.optional(),
  })
  .strict();

// ── E-mail templates ──────────────────────────────────────────────────────

export const EmailTemplatesCreateArgsSchema = CreateEmailTemplateDTOSchema;

export const EmailTemplateArgsSchema = z.object({ templateId: id }).strict();

export const EmailTemplatesUpdateArgsSchema =
  CreateEmailTemplateDTOSchema.partial()
    .extend({ templateId: id })
    .refine(
      ({ templateId: _templateId, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      { message: "Nothing to change" },
    );

// ── Devices and WhatsApp templates ────────────────────────────────────────

export const DeviceArgsSchema = z.object({ deviceId: id }).strict();

export const TemplatesSyncArgsSchema = SyncAccountTemplatesDTOSchema;

export const TemplatesListArgsSchema = ListAccountTemplatesQuerySchema;

/**
 * The dashboard's webhook settings without the receivers' secrets: what an
 * agent asks is kept as it came for the approval, and a secret is never kept
 * in clear. The URLs pass the same checks (https, port).
 */
export const DevicesUpdateWebhooksArgsSchema =
  UpdateDeviceWebhooksDTOSchema.omit({
    onReceiveSecret: true,
    onWaitingSecret: true,
  })
    .extend({ deviceId: id })
    .refine(
      ({ deviceId: _deviceId, waiting, ...urls }) =>
        Object.values(urls).some((url) => url !== undefined) ||
        Object.values(waiting ?? {}).some((value) => value !== undefined),
      { message: "Nothing to change" },
    );

export type DevicesUpdateWebhooksArgs = z.infer<
  typeof DevicesUpdateWebhooksArgsSchema
>;
