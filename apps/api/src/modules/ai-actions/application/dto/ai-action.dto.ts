import { z } from "zod";
import {
  AI_ACTION_HANDOFF_KIND,
  AI_ACTION_KIND_KEYS,
  AI_ACTION_LIST_TABS,
  AI_ACTION_STATUSES,
  AI_ACTION_TARGET_TYPES,
  MAX_AI_ACTION_DECISION_REASON,
} from "@pingo/shared-types";

export const AI_ACTIONS_PAGE_SIZE = 30;

const instant = z.string().datetime({ offset: true });

/** `POST /ai/actions/list` body. */
export const ListAiActionsDTOSchema = z
  .object({
    tab: z.enum(AI_ACTION_LIST_TABS),
    agentIds: z.array(z.string().uuid()).max(50).optional(),
    statuses: z
      .array(z.enum(AI_ACTION_STATUSES))
      .max(AI_ACTION_STATUSES.length)
      .optional(),
    kinds: z
      .array(z.enum([...AI_ACTION_KIND_KEYS, AI_ACTION_HANDOFF_KIND]))
      .max(60)
      .optional(),
    targetTypes: z.array(z.enum(AI_ACTION_TARGET_TYPES)).max(8).optional(),
    contactId: z.string().uuid().optional(),
    pipelineId: z.string().uuid().optional(),
    chatId: z.string().min(1).max(200).optional(),
    dealId: z.string().uuid().optional(),
    search: z
      .string()
      .trim()
      .max(200)
      .transform((term) => term || undefined)
      .optional(),
    from: instant.optional(),
    to: instant.optional(),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(100).default(AI_ACTIONS_PAGE_SIZE),
  })
  .strict();

/** `POST /ai/actions/:id/adjust` body. */
export const AdjustAiActionDTOSchema = z
  .object({
    reason: z.string().trim().min(1).max(MAX_AI_ACTION_DECISION_REASON),
  })
  .strict();

export type AdjustAiActionDTO = z.infer<typeof AdjustAiActionDTOSchema>;

export type ListAiActionsDTO = z.infer<typeof ListAiActionsDTOSchema>;
