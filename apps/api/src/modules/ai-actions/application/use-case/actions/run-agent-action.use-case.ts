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
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type {
  CreateAiActionData,
  IAiActionsRepository,
} from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import {
  type ActionDescription,
  MASS_ACTION_LIMIT,
} from "@modules/ai-actions/domain/value-object/action-description";
import {
  agentOrigin,
  type ChangeOrigin,
} from "@modules/ai-actions/domain/value-object/actor";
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
}

export type AgentActionOutcome<Result> =
  | { status: "executed"; actionId: string; result: Result }
  | { status: "pending"; actionId: string; code: string; duplicate: boolean };

/** The same request, asked again while the first one waits. */
export function dedupeHashOf(kind: string, args: unknown): string {
  return createHash("sha256")
    .update(`${kind}\n${stableJson(args)}`)
    .digest("hex");
}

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
      if (description.dealId) {
        await this.work.claimDeal(accountId, description.dealId, agent.id);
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
    const created = await this.actions.create({
      ...base,
      mode: "approval",
      status: "pending",
      dedupeHash,
    });
    if (!created) {
      const waiting = await this.actions.findPendingByDedupe(
        accountId,
        agent.id,
        dedupeHash,
      );
      if (waiting) {
        return {
          status: "pending",
          actionId: waiting.id,
          code: waiting.toJSON().code,
          duplicate: true,
        };
      }
      // It was decided between the two reads: ask again, once.
      return this.ask(input, { ...base, code: newActionCode() });
    }
    if (created.dealId) {
      await this.work.recordDealEvent(accountId, created.dealId, {
        type: "action_required",
        payload: { kind, mode: "approval", title: created.title },
        origin: agentOrigin(agent.id),
        aiActionId: created.id,
      });
    }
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
    const { accountId, agent, kind } = input;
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
      if (base.dealId) {
        await this.work.recordDealEvent(accountId, base.dealId, {
          type: "action_failed",
          payload: { kind, title: base.title, error: reason },
          origin,
          aiActionId: id,
        });
      }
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
}
