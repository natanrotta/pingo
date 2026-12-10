import { z } from "zod";
import {
  PIPELINE_WEBHOOK_FIELDS,
  PIPELINE_WEBHOOK_LIMITS,
  PIPELINE_WEBHOOK_MODES,
} from "@pingo/shared-types";

const tagIdsField = z
  .array(z.string().uuid())
  .max(PIPELINE_WEBHOOK_LIMITS.tagsMax)
  .transform((ids) => [...new Set(ids)]);

/** The rules a mapping must follow (each field once, the phone or the
 *  e-mail) are the use case's: they answer `PIPELINE_WEBHOOK_INVALID_MAPPING`.
 *  Here, only its shape; more lines than fields always repeat one. */
const fieldMapField = z
  .array(
    z
      .object({
        key: z.string().trim().min(1).max(PIPELINE_WEBHOOK_LIMITS.keyMax),
        field: z.enum(PIPELINE_WEBHOOK_FIELDS),
      })
      .strict(),
  )
  .max(PIPELINE_WEBHOOK_FIELDS.length * 2);

/** `POST /pipeline/pipelines/:id/webhooks` and `PUT /pipeline/webhooks/:id`:
 *  the whole form. `pipelineId` is read on PUT only (a move). */
export const SavePipelineWebhookDTOSchema = z
  .object({
    pipelineId: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(PIPELINE_WEBHOOK_LIMITS.nameMax),
    mode: z.enum(PIPELINE_WEBHOOK_MODES),
    stageId: z.string().uuid().nullable().optional(),
    fields: fieldMapField,
    contactTagIds: tagIdsField,
    dealTagIds: tagIdsField,
    reuseContact: z.boolean(),
    requireToken: z.boolean(),
  })
  .strict();

export type SavePipelineWebhookDTO = z.infer<
  typeof SavePipelineWebhookDTOSchema
>;

export const SetPipelineWebhookActiveDTOSchema = z
  .object({ isActive: z.boolean() })
  .strict();

export type SetPipelineWebhookActiveDTO = z.infer<
  typeof SetPipelineWebhookActiveDTOSchema
>;

/** A JSON object to simulate (not an array, not a value). */
export const TestPipelineWebhookDTOSchema = z
  .object({ payload: z.record(z.string(), z.unknown()) })
  .strict();

export type TestPipelineWebhookDTO = z.infer<
  typeof TestPipelineWebhookDTOSchema
>;
