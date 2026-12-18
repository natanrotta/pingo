import { inject, injectable } from "tsyringe";
import type {
  AiActionDetailDTO,
  AiActionKind,
  AiActionVia,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ActionNoticeService } from "@modules/ai-actions/application/service/action-notice.service";
import { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import type { AiAction } from "@modules/ai-actions/domain/entity/ai-action.entity";
import type { IAgentActionCatalog } from "@modules/ai-actions/domain/provider/agent-action-catalog.interface";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import {
  agentOrigin,
  userOrigin,
} from "@modules/ai-actions/domain/value-object/actor";
import { ConflictError, ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { aiActionNotFound } from "./assume-handoff.use-case";

export interface DecideAiActionInput {
  accountId: string;
  /** The account's user: who clicked, or whose verified number answered. */
  userId: string;
  actionId: string;
  decision: "approved" | "refused";
  via?: AiActionVia;
}

const notPending = (): ConflictError =>
  new ConflictError(
    "This action does not wait for anyone any more",
    undefined,
    ErrorCodes.AI_ACTION_NOT_PENDING,
  );

/**
 * The user's answer to an approval. A yes runs exactly what was asked, checked
 * again; a failure there is the action's outcome, not an error of the answer.
 * A no runs nothing and gives the chat or the deal to the user. Two answers to
 * the same request: the first one wins.
 */
@injectable()
export class DecideAiActionUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
    @inject(DI_TOKENS.AgentActionCatalog)
    private readonly catalog: IAgentActionCatalog,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
    @inject(ActionDecidedNotifier)
    private readonly notifier: ActionDecidedNotifier,
    @inject(ActionNoticeService)
    private readonly notices: ActionNoticeService,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
  ) {}

  async execute({
    accountId,
    userId,
    actionId,
    decision,
    via = "dashboard",
  }: DecideAiActionInput): Promise<AiActionDetailDTO> {
    const found = await this.actions.findById(accountId, actionId);
    if (!found) throw aiActionNotFound();
    if (found.status !== "pending") throw notPending();

    const decided = await this.actions.transition(
      accountId,
      actionId,
      ["pending"],
      {
        status: decision,
        decidedVia: via,
        decidedByUserId: userId,
        event: { type: "decided", detail: { decision, via } },
      },
    );
    if (!decided) throw notPending();
    this.logger.info(
      { accountId, userId, actionId, decision, via, kind: decided.kind },
      "ai action decided",
    );
    if (decided.dealId) {
      await this.work.recordDealEvent(accountId, decided.dealId, {
        type: "action_resolved",
        payload: { kind: decided.kind, outcome: decision, via },
        origin: userOrigin(userId),
        aiActionId: actionId,
      });
    }

    if (decision === "approved") await this.run(decided);
    else await this.takeOver(decided, userId);
    // After it ran: the agent is told the result with the decision.
    await this.notifier.notify(accountId, actionId);

    const [current, events] = await Promise.all([
      this.actions.findById(accountId, actionId),
      this.actions.findEvents(accountId, actionId),
    ]);
    if (!current) throw aiActionNotFound();
    return current.toDetailJSON(events);
  }

  private async run(action: AiAction): Promise<void> {
    const { accountId, id, agentId } = action;
    const origin = { ...agentOrigin(agentId), aiActionId: id };
    try {
      // Days may have passed since it was asked (P8): the agent still
      // exists and is on, and the chat or the deal is still its own.
      const agent = await this.agents.findById(accountId, agentId);
      if (!agent?.active) {
        throw new ForbiddenError(
          "This agent is turned off",
          undefined,
          ErrorCodes.AGENT_INACTIVE,
        );
      }
      // Approval cannot override a policy revoked after this request was made.
      if (agent.modeOf(action.kind as AiActionKind) === "blocked") {
        throw new ForbiddenError(
          "This agent may not do this action",
          { action: action.kind },
          ErrorCodes.AGENT_ACTION_BLOCKED,
        );
      }
      if (action.chatId) {
        await this.work.claimChat(accountId, action.chatId, agentId);
      }
      if (action.dealId) {
        await this.work.claimDeal(accountId, action.dealId, agentId);
      }
      const result = await this.catalog.runApproved({
        accountId,
        agentId,
        // A handoff never waits for an approval.
        kind: action.kind as AiActionKind,
        args: action.args,
        origin,
      });
      await this.actions.transition(accountId, id, ["approved"], {
        status: "approved",
        result: result ?? null,
        event: { type: "executed" },
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown error";
      await this.actions.transition(accountId, id, ["approved"], {
        status: "failed",
        error: reason,
        event: { type: "failed", detail: { error: reason } },
      });
      if (action.dealId) {
        await this.work.recordDealEvent(accountId, action.dealId, {
          type: "action_failed",
          payload: { kind: action.kind, title: action.title, error: reason },
          origin,
          aiActionId: id,
        });
      }
      this.logger.warn(
        { accountId, actionId: id, kind: action.kind, reason },
        "approved ai action failed",
      );
      await this.notices.notify(accountId, id, "failure");
    }
  }

  /** D17: what was refused goes to the user. Best effort: the no stands. */
  private async takeOver(action: AiAction, userId: string): Promise<void> {
    const { accountId } = action;
    const assignee = { type: "user" as const, userId };
    try {
      if (action.chatId) {
        await this.work.assignChat(
          accountId,
          action.chatId,
          assignee,
          userOrigin(userId),
        );
      }
      if (action.dealId) {
        await this.work.assignDeal(
          accountId,
          action.dealId,
          assignee,
          userOrigin(userId),
        );
      }
    } catch (error) {
      this.logger.error(
        { err: error, accountId, actionId: action.id },
        "refused ai action: work not given to the user",
      );
    }
  }
}
