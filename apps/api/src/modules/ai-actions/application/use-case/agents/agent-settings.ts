import { randomBytes } from "node:crypto";
import {
  AI_ACTION_KINDS,
  type AgentPolicy,
  type AiActionKind,
} from "@pingo/shared-types";
import { BadRequestError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** Refuses `direct` on the actions that always need an approval, whoever asks. */
export function assertPolicyAllowed(policy: Partial<AgentPolicy>): void {
  const refused = AI_ACTION_KINDS.filter(
    ({ key, directAllowed }) =>
      !directAllowed && policy[key as AiActionKind] === "direct",
  ).map(({ key }) => key);
  if (refused.length > 0) {
    throw new BadRequestError(
      "This action cannot run without an approval",
      { actions: refused },
      ErrorCodes.AGENT_POLICY_DIRECT_NOT_ALLOWED,
    );
  }
}

/** What signs `action.decided` for one agent. Shown once, then only sealed. */
export const generateAgentWebhookSecret = (): string =>
  randomBytes(32).toString("hex");

export const agentNotFound = (): NotFoundError =>
  new NotFoundError("Agent not found", undefined, ErrorCodes.AGENT_NOT_FOUND);
