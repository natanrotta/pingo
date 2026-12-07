import { z } from "zod";
import { MAX_DEAL_LOST_REASON_LENGTH } from "@pingo/shared-types";

export const CreateLostReasonDTOSchema = z
  .object({
    label: z.string().trim().min(1).max(MAX_DEAL_LOST_REASON_LENGTH),
  })
  .strict();

export type CreateLostReasonDTO = z.infer<typeof CreateLostReasonDTOSchema>;
