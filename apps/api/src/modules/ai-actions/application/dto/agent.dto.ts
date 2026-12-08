import { z } from "zod";
import {
  AGENT_COLOR_COUNT,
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

export const CreateAgentDTOSchema = z
  .object({
    name,
    color,
    active: z.boolean().default(true),
    policy: policy.default({}),
    responseWebhookUrl: responseWebhookUrl.default(null),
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
  })
  .strict()
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: "Nothing to update",
  });

export type UpdateAgentDTO = z.infer<typeof UpdateAgentDTOSchema>;
