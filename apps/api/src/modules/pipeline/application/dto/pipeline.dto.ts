import { z } from "zod";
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

export type UpdatePipelineDTO = z.infer<typeof UpdatePipelineDTOSchema>;
