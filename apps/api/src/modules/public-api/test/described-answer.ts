import { fromJsonSchema } from "@modelcontextprotocol/server";
import { answerSchema } from "@modules/public-api/application/service/output-schema";
import type { ToolContent } from "@modules/public-api/application/service/tool-answer";
import type { WhatsAppTool } from "@modules/public-api/application/service/whatsapp-tools.service";

/** What the server checks before it answers: a tool that reads gives data, and
 *  in the shape it says. Out of it, the client gets an error. */
export function expectDescribed(
  { name, output }: WhatsAppTool,
  answer: ToolContent[],
): void {
  if (!output) return;
  const data = answer.flatMap((part) =>
    part.type === "text" && part.structured ? [part.structured] : [],
  );
  expect(data, name).toHaveLength(1);
  const checked = fromJsonSchema(answerSchema(output))["~standard"].validate(
    data[0],
  );
  expect(checked, name).not.toHaveProperty("issues");
}

/** The tool with that check on what it answers. */
export const described = (tool: WhatsAppTool): WhatsAppTool => ({
  ...tool,
  run: async (args, context) => {
    const answer = await tool.run(args, context);
    expectDescribed(tool, answer);
    return answer;
  },
});
