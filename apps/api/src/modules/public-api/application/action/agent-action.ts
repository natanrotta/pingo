import { container } from "tsyringe";
import type { z } from "zod";
import type { AiActionKind } from "@pingo/shared-types";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import { RunAgentActionUseCase } from "@modules/ai-actions/application/use-case/actions";
import type { ApprovedActionCall } from "@modules/ai-actions/domain/provider/agent-action-catalog.interface";
import type { ActionDescription } from "@modules/ai-actions/domain/value-object/action-description";
import type { ChangeOrigin } from "@modules/ai-actions/domain/value-object/actor";
import {
  AccountLanguageService,
  type Translate,
} from "@modules/public-api/application/service/account-language.service";
import { wrapUntrusted } from "@modules/public-api/application/service/untrusted-data.builder";
import type {
  ToolContent,
  WhatsAppTool,
} from "@modules/public-api/application/service/whatsapp-tools.service";
import { BadRequestError, ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** Who acts and how what it does is written for the account's user. */
export interface ActionContext {
  accountId: string;
  agentId: string;
  t: Translate;
}

/** A call that no policy decides: who makes it, and why in its words. */
export interface UnruledCall extends ActionContext {
  agent: Agent;
  tokenId: string | null;
  reason: string | null;
}

/** What a call is about, and which action of the agent's policy it is. */
export interface ActionPlan extends ActionDescription {
  kind: AiActionKind;
  /**
   * The arguments an approval keeps, in place of the ones that came. For a
   * call that names who it reaches by a filter: the filter is answered now
   * and the approval keeps who it found, so the user's yes runs on the people
   * they were shown, not on whoever matches days later.
   */
  frozenArgs?: unknown;
}

/**
 * One write an agent can ask for, in one place: the tool the model sees, what
 * the call is about (the line of the history, what an approval shows and which
 * chat or deal must be the agent's) and the use case that performs it.
 */
export interface AgentAction<
  Schema extends z.ZodTypeAny = z.ZodTypeAny,
  Result = unknown,
> {
  /** The tool's name. */
  name: string;
  title: string;
  description: string;
  properties: Record<string, unknown>;
  required?: string[];
  /** What is enforced; `properties` is only what the model reads. */
  args: Schema;
  /**
   * Reads what the call points to and changes nothing. It runs again before
   * an approved action does: whatever it refuses then (a chat that is gone, a
   * deal that moved) fails the action instead of acting on something else.
   */
  plan(args: z.output<Schema>, context: ActionContext): Promise<ActionPlan>;
  execute(
    args: z.output<Schema>,
    context: ActionContext & { origin: ChangeOrigin },
  ): Promise<Result>;
  /** What the model reads back. Default: the result, as data. */
  answer?(result: Result): ToolContent[];
  /**
   * For the calls of this tool that are not the policy's to decide (an agent
   * can always pass its work on to the user). It gets the arguments as they
   * came, without `reason`, before `args` reads them: when it answers, the
   * call ends there, outside the policy and never frozen for an approval;
   * null sends the call through the policy, as every other one.
   */
  unruled?(raw: unknown, call: UnruledCall): Promise<ToolContent[] | null>;
}

/** Ties an action's arguments to its schema. */
export const defineAction = <Schema extends z.ZodTypeAny, Result>(
  action: AgentAction<Schema, Result>,
): AgentAction => action as unknown as AgentAction;

const MAX_REASON = 500;
const MAX_TEXT_IN_ANSWER = 4000;

const REASON = {
  type: "string",
  maxLength: MAX_REASON,
  description:
    "Why you are doing this, in one short sentence, in the user's language. The user reads it in the history and when the action waits for an approval.",
};

/** What an approval freezes: enough to run the same call again. */
interface FrozenCall {
  tool: string;
  args: unknown;
}

const contextOf = async (
  accountId: string,
  agentId: string,
): Promise<ActionContext> => ({
  accountId,
  agentId,
  t: await container.resolve(AccountLanguageService).translator(accountId),
});

/** `reason` is everyone's: it is taken out before an action reads its own. */
function splitReason(raw: unknown): { reason: string | null; rest: unknown } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { reason: null, rest: raw ?? {} };
  }
  const { reason, ...rest } = raw as Record<string, unknown>;
  if (reason === undefined || reason === null) return { reason: null, rest };
  if (typeof reason !== "string" || reason.length > MAX_REASON) {
    throw new BadRequestError(
      `reason: a text of up to ${MAX_REASON} characters`,
      undefined,
      ErrorCodes.BAD_REQUEST,
    );
  }
  return { reason, rest };
}

/** The MCP tool of an action: every call goes through the agent's policy. */
export function toTool(action: AgentAction): WhatsAppTool {
  return {
    name: action.name,
    title: action.title,
    description: action.description,
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: { ...action.properties, reason: REASON },
      ...(action.required ? { required: action.required } : {}),
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      if (!agent) {
        throw new ForbiddenError(
          "Connect through the agent's URL",
          undefined,
          ErrorCodes.AGENT_REQUIRED,
        );
      }
      const { reason, rest } = splitReason(raw);
      const context = await contextOf(access.accountId, agent.id);
      const unruled = await action.unruled?.(rest, {
        ...context,
        agent,
        tokenId: access.tokenId,
        reason,
      });
      if (unruled) return unruled;
      const args: unknown = action.args.parse(rest);
      const { kind, frozenArgs, ...description } = await action.plan(
        args,
        context,
      );
      const frozen: FrozenCall = {
        tool: action.name,
        args: frozenArgs ?? rest,
      };
      const outcome = await container.resolve(RunAgentActionUseCase).execute({
        accountId: access.accountId,
        agent,
        tokenId: access.tokenId,
        kind,
        args: frozen,
        reason,
        describe: async () => description,
        execute: (origin) => action.execute(args, { ...context, origin }),
      });
      if (outcome.status === "pending") {
        return [
          {
            type: "text",
            text: JSON.stringify({
              status: "pending_approval",
              actionId: outcome.actionId,
              message: context.t("pending.answer"),
            }),
          },
        ];
      }
      return action.answer
        ? action.answer(outcome.result)
        : [
            {
              type: "text",
              text: wrapUntrusted(outcome.result, MAX_TEXT_IN_ANSWER),
            },
          ];
    },
  };
}

/**
 * Runs what the user approved: the same call, read again from the start. An
 * action that left the catalog, or arguments it no longer accepts, fail here.
 */
export async function runApprovedAction(
  actions: readonly AgentAction[],
  call: ApprovedActionCall,
): Promise<unknown> {
  const frozen = call.args as Partial<FrozenCall> | null;
  const action = actions.find(({ name }) => name === frozen?.tool);
  if (!action) {
    throw new BadRequestError(
      "This action does not exist any more",
      undefined,
      ErrorCodes.BAD_REQUEST,
    );
  }
  const args: unknown = action.args.parse(frozen?.args ?? {});
  const context = await contextOf(call.accountId, call.agentId);
  const plan = await action.plan(args, context);
  if (plan.kind !== call.kind) {
    // What the call is changed since it was asked (a chat that now exists, a
    // person that became a group): not what the user said yes to.
    throw new BadRequestError(
      "This is no longer the action that was approved",
      undefined,
      ErrorCodes.BAD_REQUEST,
    );
  }
  return action.execute(args, { ...context, origin: call.origin });
}
