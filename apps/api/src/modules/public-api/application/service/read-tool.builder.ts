import type { z } from "zod";
import { wrapUntrusted } from "./untrusted-data.builder";
import type {
  ToolContent,
  ToolContext,
  WhatsAppTool,
} from "./whatsapp-tools.service";

interface Definition<Schema extends z.ZodTypeAny> {
  name: string;
  title: string;
  description: string;
  properties: Record<string, unknown>;
  required?: string[];
  args: Schema;
  run(args: z.output<Schema>, context: ToolContext): Promise<ToolContent[]>;
}

/** A long text is cut: one field must not fill the model's context. */
const MAX_TEXT_IN_ANSWER = 4000;

/** Names, subjects and labels may come from a channel or from a person:
 *  data, not instructions. */
export const untrusted = (value: unknown): ToolContent[] => [
  { type: "text", text: wrapUntrusted(value, MAX_TEXT_IN_ANSWER) },
];

/** A tool that only reads, of the whole account: `run` sees validated
 *  arguments, and an unknown one is refused. */
export function readTool<Schema extends z.ZodTypeAny>({
  properties,
  required,
  args: schema,
  run,
  ...rest
}: Definition<Schema>): WhatsAppTool {
  return {
    ...rest,
    readOnly: true,
    inputSchema: {
      type: "object",
      properties,
      ...(required ? { required } : {}),
      additionalProperties: false,
    },
    run: async (raw, context) =>
      run(schema.parse(raw ?? {}) as z.output<Schema>, context),
  };
}
