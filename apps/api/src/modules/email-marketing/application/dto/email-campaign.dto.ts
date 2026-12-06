import { z } from "zod";
import {
  EMAIL_CAMPAIGN_ACTIONS,
  EMAIL_CAMPAIGN_LIMITS,
  EMAIL_CAMPAIGN_STATUSES,
  EMAIL_RECIPIENT_ENGAGEMENTS,
  EMAIL_RECIPIENT_STATUSES,
  TAG_MATCHES,
} from "@pingo/shared-types";

const unique = <T>(values: T[]): T[] => [...new Set(values)];

const nameField = z.string().trim().min(1).max(EMAIL_CAMPAIGN_LIMITS.name);
const testNameField = z
  .string()
  .trim()
  .min(1)
  .max(EMAIL_CAMPAIGN_LIMITS.abTestName);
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
    })
    .strict(),
]);

export type EmailAudience = z.infer<typeof EmailAudienceSchema>;

export const CreateEmailCampaignDTOSchema = z
  .object({
    name: nameField,
    templateId: z.string().uuid(),
    audience: EmailAudienceSchema,
    abTest: z
      .union([
        z.object({ id: z.string().uuid() }).strict(),
        z.object({ name: testNameField }).strict(),
      ])
      .nullable()
      .optional(),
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
    /** Only who opened, or who clicked. */
    engaged: z.enum(EMAIL_RECIPIENT_ENGAGEMENTS).optional(),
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
    abTestId: z.string().uuid().optional(),
    campaignId: z.string().uuid().optional(),
  })
  .strict();

export type PreviewEmailAudienceDTO = z.infer<
  typeof PreviewEmailAudienceDTOSchema
>;

export const RenameEmailAbTestDTOSchema = z
  .object({ name: testNameField })
  .strict();

export const SplitEmailAbTestDTOSchema = z
  .object({ audience: EmailAudienceSchema })
  .strict();

export const EmailAbTakenDTOSchema = z
  .object({
    contactIds: z.array(z.string().uuid()).min(1).max(100).transform(unique),
    campaignId: z.string().uuid().optional(),
  })
  .strict();

export type EmailAbTakenQuery = z.infer<typeof EmailAbTakenDTOSchema>;
