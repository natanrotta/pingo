import { createHash, randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import {
  aiActionKind,
  type AiActionKind,
  type AiActionMode,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ActionNoticeService } from "@modules/ai-actions/application/service/action-notice.service";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import {
  type AiAction,
  newActionCode,
} from "@modules/ai-actions/domain/entity/ai-action.entity";
import { needsOwnDeal } from "@modules/ai-actions/domain/value-object/deal-ownership";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type {
  AiActionTransition,
  CreateAiActionData,
  IAiActionsRepository,
  WorkCall,
} from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import {
  type ActionDescription,
  MASS_ACTION_LIMIT,
} from "@modules/ai-actions/domain/value-object/action-description";
import {
  agentOrigin,
  type ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import { AppError, ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface RunAgentActionInput<Result> {
  accountId: string;
  agent: Agent;
  tokenId: string | null;
  kind: AiActionKind;
  /** Frozen as they came: an approval runs exactly these. */
  args: unknown;
  /** Why the agent asks, in its words. */
  reason?: string | null;
  /** Reads what the action is about. Throwing here records nothing: the
   *  call was not understood (bad id, bad input). */
  describe: () => Promise<ActionDescription>;
  execute: (origin: ChangeOrigin) => Promise<Result>;
  /** The work it answers, already known to be the agent's. */
  work?: WorkCall | null;
}

export type AgentActionOutcome<Result> =
  | { status: "executed"; actionId: string; result: Result }
  | { status: "pending"; actionId: string; code: string; duplicate: boolean }
  /** This call of the work was made already, and is not made again. */
  | { status: "repeated"; actionId: string; action: AiAction };

/** The same request, asked again while the first one waits. */
export function dedupeHashOf(kind: string, args: unknown): string {
  return createHash("sha256")
    .update(`${kind}\n${stableJson(args)}`)
    .digest("hex");
}

/** A call of a tool as it came, before anything is read: how the same one is
 *  known when a work is delivered twice. */
export const workCallOf = (tool: string, args: unknown): string =>
  dedupeHashOf(tool, args);

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** What the agent's policy says, except that an action that can never run
 *  without a yes asks for it whatever was saved. */
const modeFor = (agent: Agent, kind: AiActionKind): AiActionMode => {
  const mode = agent.modeOf(kind);
  return mode === "direct" && !aiActionKind(kind).directAllowed
    ? "approval"
    : mode;
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : "Unknown error";

/**
 * Every write an agent asks for goes through here: the policy decides whether
 * it runs, waits for the user or is refused, the chat or the deal must be the
 * agent's, and whatever happens leaves one line in the history.
 */
@injectable()
export class RunAgentActionUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
    @inject(ActionNoticeService)
    private readonly notices: ActionNoticeService,
  ) {}

  async execute<Result>(
    input: RunAgentActionInput<Result>,
  ): Promise<AgentActionOutcome<Result>> {
    const { accountId, agent, kind } = input;
    const policy = modeFor(agent, kind);
    const description = await input.describe();
    const base = this.baseRow(input, description);

    if (policy === "blocked") {
      await this.record({ ...base, mode: "direct", status: "blocked" });
      throw new ForbiddenError(
        "This agent may not do this action",
        { action: kind },
        ErrorCodes.AGENT_ACTION_BLOCKED,
      );
    }

    try {
      if (description.chatId) {
        await this.work.claimChat(accountId, description.chatId, agent.id);
      }
      if (description.dealId && needsOwnDeal(kind)) {
        await this.work.requireDeal(accountId, description.dealId, agent.id);
      }
    } catch (error) {
      if (
        error instanceof AppError &&
        error.code === ErrorCodes.AGENT_NOT_ASSIGNEE
      ) {
        await this.record({
          ...base,
          mode: "direct",
          status: "blocked",
          error: error.message,
        });
      }
      throw error;
    }

    const asksFirst =
      policy === "approval" || (description.itemCount ?? 0) > MASS_ACTION_LIMIT;
    return asksFirst ? this.ask(input, base) : this.run(input, base);
  }

  private baseRow(
    input: RunAgentActionInput<unknown>,
    description: ActionDescription,
  ): Omit<CreateAiActionData, "mode" | "status"> {
    return {
      accountId: input.accountId,
      agentId: input.agent.id,
      tokenId: input.tokenId,
      kind: input.kind,
      title: description.title,
      summary: description.summary ?? null,
      reason: input.reason?.trim() || null,
      args: input.args,
      chatId: description.chatId ?? null,
      dealId: description.dealId ?? null,
      contactId: description.contactId ?? null,
      campaignId: description.campaignId ?? null,
      pipelineId: description.pipelineId ?? null,
      targetType: description.target?.type ?? null,
      targetLabel: description.target?.label ?? null,
      body: description.body ?? null,
      code: newActionCode(),
      workId: input.work?.workId ?? null,
    };
  }

  /** The history never stops the answer the agent is owed. */
  private async record(data: CreateAiActionData): Promise<AiAction | null> {
    try {
      return await this.actions.create(data);
    } catch (error) {
      this.logger.error(
        { err: error, accountId: data.accountId, agentId: data.agentId },
        "ai action not recorded",
      );
      return null;
    }
  }

  private async ask<Result>(
    input: RunAgentActionInput<Result>,
    base: Omit<CreateAiActionData, "mode" | "status">,
  ): Promise<AgentActionOutcome<Result>> {
    const { accountId, agent, kind } = input;
    const dedupeHash = dedupeHashOf(kind, input.args);
    const same = await this.actions.findUnsettledByDedupe(
      accountId,
      agent.id,
      dedupeHash,
    );
    if (same) {
      return {
        status: "pending",
        actionId: same.id,
        code: same.toJSON().code,
        duplicate: true,
      };
    }
    const created = await this.actions.create({
      ...base,
      mode: "approval",
      status: "pending",
      dedupeHash,
      workCall: input.work?.call ?? null,
    });
    // Asked by another call between the two: read that one.
    const repeated = created ? null : await this.earlier(input);
    if (repeated) {
      return { status: "repeated", actionId: repeated.id, action: repeated };
    }
    if (!created) return this.ask(input, { ...base, code: newActionCode() });
    this.logger.info(
      { accountId, agentId: agent.id, actionId: created.id, kind },
      "ai action waits for approval",
    );
    await this.notices.notify(accountId, created.id, "approval");
    return {
      status: "pending",
      actionId: created.id,
      code: created.toJSON().code,
      duplicate: false,
    };
  }

  private async run<Result>(
    input: RunAgentActionInput<Result>,
    base: Omit<CreateAiActionData, "mode" | "status">,
  ): Promise<AgentActionOutcome<Result>> {
    const { accountId, agent, work } = input;
    if (work) return this.runOnce(input, base, work);
    // Known before the row: the lines it writes in a deal's history open it.
    const id = randomUUID();
    const origin: ChangeOrigin = { ...agentOrigin(agent.id), aiActionId: id };
    let result: Result;
    try {
      result = await input.execute(origin);
    } catch (error) {
      const reason = messageOf(error);
      const recorded = await this.record({
        ...base,
        id,
        mode: "direct",
        status: "failed",
        error: reason,
        event: { type: "failed", detail: { error: reason } },
      });
      if (recorded) await this.notices.notify(accountId, id, "failure");
      throw error;
    }
    await this.record({
      ...base,
      id,
      mode: "direct",
      status: "executed",
      result: result ?? null,
      event: { type: "executed" },
    });
    return { status: "executed", actionId: id, result };
  }

  /** The row comes first here: it is what stops the same call of a work from
   *  running twice, at the same time too. */
  private async runOnce<Result>(
    input: RunAgentActionInput<Result>,
    base: Omit<CreateAiActionData, "mode" | "status">,
    work: WorkCall,
  ): Promise<AgentActionOutcome<Result>> {
    const { accountId, agent } = input;
    const startedAt = new Date();
    const claimed = await this.actions.create({
      ...base,
      mode: "direct",
      status: "executing",
      workCall: work.call,
      runAt: startedAt,
    });
    if (!claimed) {
      const action = await this.earlier(input);
      if (action) {
        return { status: "repeated", actionId: action.id, action };
      }
      // The other one failed meanwhile, so this one is the first again.
      return this.runOnce(input, { ...base, code: newActionCode() }, work);
    }
    const { id } = claimed;
    let result: Result;
    try {
      result = await input.execute({
        ...agentOrigin(agent.id),
        aiActionId: id,
      });
    } catch (error) {
      const reason = messageOf(error);
      const settled = await this.settle(accountId, id, {
        ofRun: startedAt,
        status: "failed",
        error: reason,
        event: { type: "failed", detail: { error: reason } },
      });
      if (settled) await this.notices.notify(accountId, id, "failure");
      throw error;
    }
    await this.settle(accountId, id, {
      ofRun: startedAt,
      status: "executed",
      result: result ?? null,
      event: { type: "executed" },
    });
    return { status: "executed", actionId: id, result };
  }

  private earlier({
    accountId,
    work,
  }: RunAgentActionInput<unknown>): Promise<AiAction | null> {
    return work
      ? this.actions.findByWorkCall(accountId, work)
      : Promise.resolve(null);
  }

  /** It ran, whatever the history says: one that cannot be written now stays
   *  as running, and a person says later whether it was done. */
  private async settle(
    accountId: string,
    id: string,
    data: AiActionTransition,
  ): Promise<AiAction | null> {
    try {
      return await this.actions.transition(
        accountId,
        id,
        ["executing", "unconfirmed"],
        data,
      );
    } catch (error) {
      this.logger.error(
        { err: error, accountId, actionId: id },
        "ai action not settled",
      );
      return null;
    }
  }
}
