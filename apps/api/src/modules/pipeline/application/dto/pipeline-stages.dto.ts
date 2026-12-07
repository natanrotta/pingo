import { z } from "zod";
import {
  MAX_CUSTOM_STAGES,
  MAX_STAGE_NAME_LENGTH,
  TAG_COLORS,
} from "@pingo/shared-types";

const StageInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(MAX_STAGE_NAME_LENGTH),
    color: z.enum(TAG_COLORS),
  })
  .strict();

/** Every stage between Base and Concluído, in order; a stage sent twice is
 *  refused. */
export const SavePipelineStagesDTOSchema = z
  .object({ stages: z.array(StageInputSchema).max(MAX_CUSTOM_STAGES) })
  .strict()
  .refine(
    ({ stages }) => {
      const ids = stages.flatMap((stage) => (stage.id ? [stage.id] : []));
      return new Set(ids).size === ids.length;
    },
    { message: "A stage is sent once", path: ["stages"] },
  );

export type SavePipelineStagesDTO = z.infer<typeof SavePipelineStagesDTOSchema>;
