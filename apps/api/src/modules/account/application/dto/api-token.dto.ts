import { z } from "zod";
import { API_TOKEN_AGENT_ACCESS } from "@pingo/shared-types";

export const CreateApiTokenDTOSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    agentAccess: z.enum(API_TOKEN_AGENT_ACCESS),
    agentIds: z
      .array(z.string().uuid())
      .max(50)
      .default([])
      .transform((ids) => [...new Set(ids)]),
  })
  .strict()
  // A `selected` token with no agent could connect as nobody.
  .refine(
    ({ agentAccess, agentIds }) =>
      agentAccess === "all" ? agentIds.length === 0 : agentIds.length > 0,
    { path: ["agentIds"] },
  );

export type CreateApiTokenDTO = z.infer<typeof CreateApiTokenDTOSchema>;
