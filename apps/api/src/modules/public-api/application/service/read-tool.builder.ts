import type { ToolHints } from "./tool-hints";
import type { z } from "zod";
import type { Output } from "./output-schema";
import type { ToolContent } from "./tool-answer";
import type { ToolContext, WhatsAppTool } from "./whatsapp-tools.service";

interface Definition<Schema extends z.ZodTypeAny, Data> {
  name: string;
  output: Output<Data>;
  hints: ToolHints;
  title: string;
  description: string;
  properties: Record<string, unknown>;
  required?: string[];
  args: Schema;
  run(
    args: z.output<Schema>,
    context: ToolContext,
  ): Promise<ToolContent<NoInfer<Data>>[]>;
}

/** A tool that only reads, of the whole account: `run` sees validated
 *  arguments, and an unknown one is refused. */
export function readTool<Schema extends z.ZodTypeAny, Data>({
  properties,
  required,
  args: schema,
  run,
  ...rest
}: Definition<Schema, Data>): WhatsAppTool {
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
