import type { AssigneeFilter } from "@pingo/shared-types";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** The filter by who has it, as every tool that lists chats takes it. */
export const CHAT_ASSIGNEE = {
  description:
    'Who the chat is with: "me" (this agent), "user", "none", or { "agentId": "<the id of another agent>" }.',
  oneOf: [
    { type: "string", enum: ["me", "user", "none"] },
    {
      type: "object",
      properties: { agentId: { type: "string" } },
      required: ["agentId"],
      additionalProperties: false,
    },
  ],
};

/** `me` is the agent of the connection: without one, it is refused. */
export function assigneeFilterOf(
  assignee: AssigneeFilter | "me" | undefined,
  agent: Agent | null,
): AssigneeFilter | undefined {
  if (assignee !== "me") return assignee;
  if (!agent) {
    throw new ForbiddenError(
      "Connect through the agent's URL",
      undefined,
      ErrorCodes.AGENT_REQUIRED,
    );
  }
  return { agentId: agent.id };
}
