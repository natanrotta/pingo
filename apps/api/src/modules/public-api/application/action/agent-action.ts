import { container } from "tsyringe";
import { z } from "zod";
import type { AiActionKind } from "@pingo/shared-types";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import {
  FindWorkCallUseCase,
  RunAgentActionUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import type { AiAction } from "@modules/ai-actions/domain/entity/ai-action.entity";
import type { ApprovedActionCall } from "@modules/ai-actions/domain/provider/agent-action-catalog.interface";
import type { ActionDescription } from "@modules/ai-actions/domain/value-object/action-description";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import {
  AccountLanguageService,
  type Translate,
} from "@modules/public-api/application/service/account-language.service";
import type { WorkCall } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { ToolHints } from "@modules/public-api/application/service/tool-hints";
import {
  type ToolContent,
  untrusted,
} from "@modules/public-api/application/service/tool-answer";
import type { WhatsAppTool } from "@modules/public-api/application/service/whatsapp-tools.service";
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
  /** The work of the agent's queue it answers. */
  work: WorkCall | null;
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
  hints: ToolHints;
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
    context: ActionContext & {
      origin: ChangeOrigin;
      /** Of an action that waited for the user: when the agent asked. */
      requestedAt?: Date;
    },
  ): Promise<Result>;
  /** What the model reads back. Default: the result, as data. */
  answer?(result: Result): ToolContent[];
  /**
   * For the calls of this tool that are not the policy's to decide (an agent
   * can always pass its work on to the user). It gets the arguments as they
   * came, without `reason` and `workId`, before `args` reads them: when it
   * answers, the call ends there, outside the policy and never frozen for an
   * approval; null sends the call through the policy, as every other one.
   */
  unruled?(raw: unknown, call: UnruledCall): Promise<ToolContent[] | null>;
}

/** Ties an action's arguments to its schema. */
export const defineAction = <Schema extends z.ZodTypeAny, Result>(
  action: AgentAction<Schema, Result>,
): AgentAction => action as unknown as AgentAction;

const MAX_REASON = 500;

const REASON = {
  type: "string",
  maxLength: MAX_REASON,
  description:
    "Why you are doing this, in one short sentence, in the user's language. The user reads it in the history and when the action waits for an approval.",
};

const WORK_ID = {
  type: "string",
  description:
    "The workId of the work of your queue this call answers. The same call with the same workId is made only once.",
};

const WorkIdSchema = z.string().uuid();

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

/** `reason` and `workId` are everyone's: they are taken out before an action
 *  reads its own. */
function splitCommon(raw: unknown): {
  reason: string | null;
  workId: string | null;
  rest: unknown;
} {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { reason: null, workId: null, rest: raw ?? {} };
  }
  const { reason, workId: sent, ...rest } = raw as Record<string, unknown>;
  const workId =
    sent === undefined || sent === null
      ? null
      : WorkIdSchema.parse(sent, { path: ["workId"] });
  if (reason === undefined || reason === null) {
    return { reason: null, workId, rest };
  }
  if (typeof reason !== "string" || reason.length > MAX_REASON) {
    throw new BadRequestError(
      `reason: a text of up to ${MAX_REASON} characters`,
      undefined,
      ErrorCodes.BAD_REQUEST,
    );
  }
  return { reason, workId, rest };
}

const say = (value: unknown): ToolContent => ({
  type: "text",
  text: JSON.stringify(value),
});

const answerOf = (action: AgentAction, result: unknown): ToolContent[] =>
  action.answer ? action.answer(result) : untrusted(result);

const waiting = (actionId: string, t: Translate): ToolContent[] => [
  say({
    status: "pending_approval",
    actionId,
    message: t("pending.answer"),
  }),
];

/** What a call that was made already answers: what the first one did, or how
 *  it is going. */
const repeated = (
  action: AgentAction,
  earlier: AiAction,
  t: Translate,
): ToolContent[] => {
  const { id: actionId, status } = earlier;
  if (status === "pending") return waiting(actionId, t);
  if (status === "executed") {
    return [
      ...answerOf(action, earlier.result),
      say({ repeated: true, actionId, message: t("work.repeated") }),
    ];
  }
  const message =
    status === "unconfirmed"
      ? "unconfirmed"
      : earlier.toJSON().mode === "handoff"
        ? "handoff"
        : "running";
  return [say({ status, actionId, message: t(`work.${message}`) })];
};

/** A key made for each try says nothing about what is asked: an agent woken
 *  again for the same work writes another one. */
const withoutKey = (args: unknown): unknown => {
  const asked = { ...(args as Record<string, unknown>) };
  delete asked["idempotencyKey"];
  return asked;
};

/** The MCP tool of an action: every call goes through the agent's policy. */
export function toTool(action: AgentAction): WhatsAppTool {
  return {
    name: action.name,
    title: action.title,
    description: action.description,
    readOnly: false,
    hints: action.hints,
    inputSchema: {
      type: "object",
      properties: { ...action.properties, reason: REASON, workId: WORK_ID },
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
      const { reason, workId, rest } = splitCommon(raw);
      const context = await contextOf(access.accountId, agent.id);
      const findWork = async () =>
        workId === null
          ? null
          : container.resolve(FindWorkCallUseCase).execute({
              accountId: access.accountId,
              agentId: agent.id,
              workId,
              tool: action.name,
              args: withoutKey(rest),
            });
      const asked = await findWork();
      const work = asked?.work ?? null;
      if (asked?.earlier) return repeated(action, asked.earlier, context.t);
      const unruled = await action.unruled?.(rest, {
        ...context,
        agent,
        tokenId: access.tokenId,
        reason,
        work,
      });
      if (unruled) return unruled;
      const args: unknown = action.args.parse(rest);
      let plan: ActionPlan;
      try {
        plan = await action.plan(args, context);
      } catch (error) {
        // The same call may have run meanwhile, and what it did is why this
        // one makes no sense any more (the deal is gone).
        const twin = (await findWork())?.earlier;
        if (twin) return repeated(action, twin, context.t);
        throw error;
      }
      const { kind, frozenArgs, ...description } = plan;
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
        work,
        describe: async () => description,
        execute: (origin) => action.execute(args, { ...context, origin }),
      });
      if (outcome.status === "repeated") {
        return repeated(action, outcome.action, context.t);
      }
      return outcome.status === "pending"
        ? waiting(outcome.actionId, context.t)
        : answerOf(action, outcome.result);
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
  return action.execute(args, {
    ...context,
    origin: call.origin,
    requestedAt: call.requestedAt,
  });
}
