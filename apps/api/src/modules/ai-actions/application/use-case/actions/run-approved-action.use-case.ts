import { inject, injectable } from "tsyringe";
import type { AiActionKind } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import { ActionNoticeService } from "@modules/ai-actions/application/service/action-notice.service";
import type { AiAction } from "@modules/ai-actions/domain/entity/ai-action.entity";
import type { IAgentActionCatalog } from "@modules/ai-actions/domain/provider/agent-action-catalog.interface";
import { needsOwnDeal } from "@modules/ai-actions/domain/value-object/deal-ownership";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type {
  AiActionRef,
  IAiActionsRepository,
} from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { agentOrigin } from "@modules/activity/domain/value-object/actor";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/**
 * Runs exactly what was approved, checked again, and tells the agent how it
 * went. A failure is the action's outcome, not an error of the job. It starts
 * once: whoever finds it started leaves it, so a process that ends midway is
 * never followed by a second run (`SweepAiActionsUseCase` asks a person).
 */
@injectable()
export class RunApprovedActionUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
    @inject(DI_TOKENS.AgentActionCatalog)
    private readonly catalog: IAgentActionCatalog,
    @inject(ActionNoticeService)
    private readonly notices: ActionNoticeService,
    @inject(ActionDecidedNotifier)
    private readonly notifier: ActionDecidedNotifier,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({ accountId, id }: AiActionRef): Promise<void> {
    const startedAt = new Date();
    const action = await this.actions.transition(accountId, id, ["approved"], {
      status: "executing",
      runAt: startedAt,
    });
    if (!action) return;

    const outcome = await this.run(action);
    const failure = "failure" in outcome ? outcome.failure : null;
    // Unconfirmed too: it took so long that it was taken as lost.
    const settled = await this.actions.transition(
      accountId,
      id,
      ["executing", "unconfirmed"],
      {
        ofRun: startedAt,
        ...("failure" in outcome
          ? {
              status: "failed",
              error: outcome.failure,
              event: { type: "failed", detail: { error: outcome.failure } },
            }
          : {
              status: "executed",
              result: outcome.result ?? null,
              event: { type: "executed" },
            }),
      },
    );
    if (failure !== null) {
      this.logger.warn(
        { accountId, actionId: id, kind: action.kind, reason: failure },
        "approved ai action failed",
      );
    }
    // A person settled it, or asked for another run, meanwhile.
    if (!settled) return;
    if (failure !== null) await this.notices.notify(accountId, id, "failure");
    await this.notifier.notify(accountId, id);
  }

  private async run(
    action: AiAction,
  ): Promise<{ result: unknown } | { failure: string }> {
    const { accountId, agentId } = action;
    // A handoff never waits for an approval.
    const kind = action.kind as AiActionKind;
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
      if (agent.modeOf(kind) === "blocked") {
        throw new ForbiddenError(
          "This agent may not do this action",
          { action: kind },
          ErrorCodes.AGENT_ACTION_BLOCKED,
        );
      }
      if (action.chatId) {
        await this.work.claimChat(accountId, action.chatId, agentId);
      }
      if (action.dealId && needsOwnDeal(kind)) {
        await this.work.requireDeal(accountId, action.dealId, agentId);
      }
      const result = await this.catalog.runApproved({
        accountId,
        agentId,
        kind,
        args: action.args,
        origin: { ...agentOrigin(agentId), aiActionId: action.id },
        requestedAt: action.createdAt,
      });
      return { result };
    } catch (error) {
      return {
        failure: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }
}
