import { z } from "zod";
import {
  MAX_PIPELINE_NAME_LENGTH,
  PIPELINE_EMOJIS,
  TAG_COLORS,
} from "@pingo/shared-types";

export const pipelineNameField = z
  .string()
  .trim()
  .min(1)
  .max(MAX_PIPELINE_NAME_LENGTH);

export const CreatePipelineGroupDTOSchema = z
  .object({
    name: pipelineNameField,
    color: z.enum(TAG_COLORS),
    emoji: z.enum(PIPELINE_EMOJIS),
  })
  .strict();

export type CreatePipelineGroupDTO = z.infer<
  typeof CreatePipelineGroupDTOSchema
>;

export const UpdatePipelineGroupDTOSchema = z
  .object({
    name: pipelineNameField.optional(),
    color: z.enum(TAG_COLORS).optional(),
    emoji: z.enum(PIPELINE_EMOJIS).optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Nothing to change",
  });

export type UpdatePipelineGroupDTO = z.infer<
  typeof UpdatePipelineGroupDTOSchema
>;
