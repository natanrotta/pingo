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

const keyField = z.string().trim().min(1).max(PIPELINE_WEBHOOK_LIMITS.keyMax);

/** The rules a mapping must follow (each field once, the phone or the
 *  e-mail) are the use case's: they answer `PIPELINE_WEBHOOK_INVALID_MAPPING`.
 *  Here, only its shape. */
const fieldMapField = z
  .array(
    z.union([
      z
        .object({ key: keyField, field: z.enum(PIPELINE_WEBHOOK_FIELDS) })
        .strict(),
      z
        .object({
          key: keyField,
          kind: z.enum(["contact", "deal"]),
          templateId: z.string().uuid(),
          fieldId: z.string().uuid(),
        })
        .strict(),
    ]),
  )
  .max(
    PIPELINE_WEBHOOK_FIELDS.length * 2 +
      PIPELINE_WEBHOOK_LIMITS.customFieldsMax,
  );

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

/** `PUT /pipeline/webhooks/:id/assignee`. */
export const SetPipelineWebhookAssigneeDTOSchema = z
  .object({
    assignee: z
      .discriminatedUnion("type", [
        z
          .object({ type: z.literal("user"), userId: z.string().uuid() })
          .strict(),
        z
          .object({ type: z.literal("agent"), agentId: z.string().uuid() })
          .strict(),
      ])
      .nullable(),
  })
  .strict();

export type SetPipelineWebhookAssigneeDTO = z.infer<
  typeof SetPipelineWebhookAssigneeDTOSchema
>;

/** A JSON object to simulate (not an array, not a value). */
export const TestPipelineWebhookDTOSchema = z
  .object({ payload: z.record(z.string(), z.unknown()) })
  .strict();

export type TestPipelineWebhookDTO = z.infer<
  typeof TestPipelineWebhookDTOSchema
>;
