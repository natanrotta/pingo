import { z } from "zod";
import {
  AGENT_COLOR_COUNT,
  AGENT_EVENT_TYPES,
  AI_ACTION_KIND_KEYS,
  AI_ACTION_MODES,
} from "@pingo/shared-types";
import { WebhookUrlSchema } from "@modules/devices/application/dto/device.dto";

const name = z.string().trim().min(1).max(60);
const color = z
  .number()
  .int()
  .min(0)
  .max(AGENT_COLOR_COUNT - 1);
// Only the actions that are sent change; an unknown action is refused.
const policy = z.record(z.enum(AI_ACTION_KIND_KEYS), z.enum(AI_ACTION_MODES));
const responseWebhookUrl = WebhookUrlSchema.nullable();
// Only the types that are sent change, as in the policy.
const hears = z.record(z.enum(AGENT_EVENT_TYPES), z.boolean());
/** More than the pipelines, or the devices, an account has any use for. */
const MAX_CHOSEN = 100;
const chosen = z
  .array(z.string().uuid())
  .max(MAX_CHOSEN)
  .transform((ids) => [...new Set(ids)]);
const reach = z
  .object({
    unassigned: z.boolean(),
    pipelineIds: chosen,
    deviceIds: chosen,
  })
  .strict();

export const CreateAgentDTOSchema = z
  .object({
    name,
    color,
    active: z.boolean().default(true),
    policy: policy.default({}),
    responseWebhookUrl: responseWebhookUrl.default(null),
    hears: hears.optional(),
    reach: reach.optional(),
    confirmsDone: z.boolean().optional(),
  })
  .strict();

export type CreateAgentDTO = z.infer<typeof CreateAgentDTOSchema>;

export const UpdateAgentDTOSchema = z
  .object({
    name: name.optional(),
    color: color.optional(),
    active: z.boolean().optional(),
    policy: policy.optional(),
    responseWebhookUrl: responseWebhookUrl.optional(),
    hears: hears.optional(),
    reach: reach.optional(),
    queuePaused: z.boolean().optional(),
    confirmsDone: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: "Nothing to update",
  });

export type UpdateAgentDTO = z.infer<typeof UpdateAgentDTOSchema>;
