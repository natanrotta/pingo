import { z } from "zod";
import { ACCOUNT_EVENT_TYPES } from "@pingo/shared-types";
import { WebhookUrlSchema } from "@modules/devices/application/dto/device.dto";

/** More than the pipelines an account has any use for. */
const MAX_PIPELINES = 100;

const unique = <T>(values: T[]): T[] => [...new Set(values)];

const eventTypes = z
  .array(z.enum(ACCOUNT_EVENT_TYPES))
  .min(1)
  .max(ACCOUNT_EVENT_TYPES.length)
  .transform(unique);
const pipelineIds = z
  .array(z.string().uuid())
  .max(MAX_PIPELINES)
  .transform(unique);

export const CreateAccountWebhookDTOSchema = z
  .object({
    url: WebhookUrlSchema,
    eventTypes,
    pipelineIds: pipelineIds.default([]),
  })
  .strict();
export type CreateAccountWebhookDTO = z.infer<
  typeof CreateAccountWebhookDTOSchema
>;

export const UpdateAccountWebhookDTOSchema = z
  .object({
    url: WebhookUrlSchema,
    eventTypes,
    pipelineIds,
    paused: z.boolean(),
  })
  .partial()
  .strict()
  .refine((change) => Object.keys(change).length > 0);
export type UpdateAccountWebhookDTO = z.infer<
  typeof UpdateAccountWebhookDTOSchema
>;

export const TestAccountWebhookDTOSchema = z
  .object({ eventType: z.enum(ACCOUNT_EVENT_TYPES) })
  .strict();
export type TestAccountWebhookDTO = z.infer<typeof TestAccountWebhookDTOSchema>;

export const EventOperationsQuerySchema = z
  .object({
    view: z.enum(["queue", "history", "events", "works", "inbox", "changes"]),
    state: z.string().trim().min(1).max(48).optional(),
    destinationId: z.string().trim().min(1).max(256).optional(),
    eventType: z.string().trim().min(1).max(128).optional(),
    httpCode: z.coerce.number().int().min(100).max(599).optional(),
    eventId: z.string().trim().min(1).max(256).optional(),
    before: z
      .string()
      .datetime()
      .refine((value) => Number.isFinite(Date.parse(value)))
      .optional(),
    beforeId: z.string().min(1).max(256).optional(),
  })
  .strict()
  .refine((q) => Boolean(q.before) === Boolean(q.beforeId));
