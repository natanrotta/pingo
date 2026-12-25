import { z } from "zod";
import {
  EMAIL_CAMPAIGN_ACTIONS,
  EMAIL_CAMPAIGN_LIMITS,
  EMAIL_CAMPAIGN_STATUSES,
  EMAIL_RECIPIENT_EVENT_TYPES,
  EMAIL_RECIPIENT_STATUSES,
  TAG_MATCHES,
} from "@pingo/shared-types";
import { ContactCampaignFilterSchema } from "@modules/contacts/application/dto/contact.dto";

const unique = <T>(values: T[]): T[] => [...new Set(values)];

const nameField = z.string().trim().min(1).max(EMAIL_CAMPAIGN_LIMITS.name);
/** An ISO 8601 instant, with its offset. */
const instantField = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));

export const EmailAudienceSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("contacts"),
      contactIds: z
        .array(z.string().uuid())
        .min(1)
        .max(EMAIL_CAMPAIGN_LIMITS.maxContactIds)
        .transform(unique),
    })
    .strict(),
  z
    .object({
      kind: z.literal("filter"),
      search: z.string().trim().max(EMAIL_CAMPAIGN_LIMITS.search).optional(),
      // Repeated ids would never match "all", which counts them.
      tagIds: z
        .array(z.string().uuid())
        .min(1)
        .max(EMAIL_CAMPAIGN_LIMITS.maxTags)
        .transform(unique)
        .optional(),
      tagMatch: z.enum(TAG_MATCHES).default("any"),
      campaigns: ContactCampaignFilterSchema.optional(),
    })
    .strict(),
]);

export type EmailAudience = z.infer<typeof EmailAudienceSchema>;

export const CreateEmailCampaignDTOSchema = z
  .object({
    name: nameField,
    templateId: z.string().uuid(),
    audience: EmailAudienceSchema,
    action: z.enum(EMAIL_CAMPAIGN_ACTIONS),
    scheduledAt: instantField.optional(),
  })
  .strict()
  .refine(
    (body) => (body.action === "schedule") === (body.scheduledAt !== undefined),
    { path: ["scheduledAt"], message: "scheduledAt goes with a schedule only" },
  );

export type CreateEmailCampaignDTO = z.infer<
  typeof CreateEmailCampaignDTOSchema
>;

export const UpdateEmailCampaignDTOSchema = z
  .object({
    name: nameField.optional(),
    templateId: z.string().uuid().optional(),
    audience: EmailAudienceSchema.optional(),
  })
  .strict();

export type UpdateEmailCampaignDTO = z.infer<
  typeof UpdateEmailCampaignDTOSchema
>;

export const ScheduleEmailCampaignDTOSchema = z
  .object({ scheduledAt: instantField })
  .strict();

export const ListEmailCampaignsQuerySchema = z
  .object({ status: z.enum(EMAIL_CAMPAIGN_STATUSES).optional() })
  .strict();

export const ListEmailRecipientsQuerySchema = z
  .object({
    status: z.enum(EMAIL_RECIPIENT_STATUSES).optional(),
    /** Only who this happened to. */
    event: z.enum(EMAIL_RECIPIENT_EVENT_TYPES).optional(),
    /** The recipient's e-mail or its contact's name; blank is no search. */
    search: z
      .string()
      .trim()
      .max(EMAIL_CAMPAIGN_LIMITS.search)
      .transform((term) => term || undefined)
      .optional(),
    cursor: z.string().uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export type ListEmailRecipientsQuery = z.infer<
  typeof ListEmailRecipientsQuerySchema
>;

export const PreviewEmailAudienceDTOSchema = z
  .object({
    audience: EmailAudienceSchema,
    templateId: z.string().uuid().optional(),
  })
  .strict();

export type PreviewEmailAudienceDTO = z.infer<
  typeof PreviewEmailAudienceDTOSchema
>;
