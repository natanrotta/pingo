import { z } from "zod";
import { SCHEDULED_MESSAGE_LIMITS } from "@pingo/shared-types";

const bodyField = z.string().trim().min(1).max(SCHEDULED_MESSAGE_LIMITS.body);
/** An ISO 8601 instant, with its offset. */
const instantField = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));

export const CreateScheduledMessageDTOSchema = z
  .object({
    body: bodyField,
    scheduledAt: instantField,
    cancelOnReply: z.boolean().default(false),
  })
  .strict();

export const UpdateScheduledMessageDTOSchema = z
  .object({
    body: bodyField.optional(),
    scheduledAt: instantField.optional(),
    cancelOnReply: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    path: ["body"],
  });

export type CreateScheduledMessageDTO = z.infer<
  typeof CreateScheduledMessageDTOSchema
>;
export type UpdateScheduledMessageDTO = z.infer<
  typeof UpdateScheduledMessageDTOSchema
>;
