import { z } from "zod";
import { MAX_STALLED_DAYS } from "@pingo/shared-types";
import { pipelineNameField } from "./pipeline-group.dto";

export const CreatePipelineDTOSchema = z
  .object({ name: pipelineNameField, groupId: z.string().uuid().optional() })
  .strict();

export type CreatePipelineDTO = z.infer<typeof CreatePipelineDTOSchema>;

export const UpdatePipelineDTOSchema = z
  .object({
    name: pipelineNameField.optional(),
    groupId: z.string().uuid().optional(),
  })
  .strict()
  .refine((body) => body.name !== undefined || body.groupId !== undefined, {
    message: "Nothing to change",
  });

/** `PUT /pipeline/pipelines/:id/stalled`. */
export const SetPipelineStalledDTOSchema = z
  .object({ days: z.number().int().min(1).max(MAX_STALLED_DAYS).nullable() })
  .strict();

export type SetPipelineStalledDTO = z.infer<typeof SetPipelineStalledDTOSchema>;

export type UpdatePipelineDTO = z.infer<typeof UpdatePipelineDTOSchema>;
