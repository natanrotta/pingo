import { z } from "zod";

export const AGENT_WORKS_PAGE_SIZE = 30;

/** `GET /ai/agents/:id/works` query. */
export const ListAgentWorksDTOSchema = z
  .object({
    /** What waits or is with the agent, or what ended; both when not given. */
    open: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(AGENT_WORKS_PAGE_SIZE),
  })
  .strict();

export type ListAgentWorksDTO = z.infer<typeof ListAgentWorksDTOSchema>;

/** `/ai/agents/:id/works/:workId`. */
export const AgentWorkParamsSchema = z.object({
  id: z.string().uuid(),
  workId: z.string().uuid(),
});

export const WorkEventsQuery = z
  .object({
    after: z.coerce.number().int().min(0).max(2147483647).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export const WorkAttemptsQuery = ListAgentWorksDTOSchema.omit({ open: true });
