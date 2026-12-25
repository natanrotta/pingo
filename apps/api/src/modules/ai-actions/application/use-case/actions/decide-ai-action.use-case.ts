import { inject, injectable } from "tsyringe";
import type { AiActionDetailDTO, AiActionVia } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import { ActionRunQueue } from "@modules/ai-actions/application/service/action-run-queue";
import type { AiAction } from "@modules/ai-actions/domain/entity/ai-action.entity";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { readActionDetail } from "./ai-action-detail";
import {
  aiActionExpired,
  aiActionNotFound,
  aiActionNotPending,
} from "./ai-action-errors";

export interface DecideAiActionInput {
  accountId: string;
  /** The account's user: who clicked, or whose verified number answered. */
  userId: string;
  actionId: string;
  decision: "approved" | "refused";
  /** Of a no that asks the agent to change it and ask again: the work stays
   *  with the agent. */
  adjustReason?: string;
  via?: AiActionVia;
}

/**
 * The user's answer to an approval. A yes is saved and what was asked runs in
 * the queue (`RunApprovedActionUseCase`), so nobody waits for it and a process
 * that ends loses nothing. A no runs nothing: it gives the chat or the deal to
 * the user or, with a reason, leaves them with the agent to try again. Two
 * answers to the same request: the first one wins.
 */
@injectable()
export class DecideAiActionUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
    @inject(ActionRunQueue)
    private readonly runs: ActionRunQueue,
    @inject(ActionDecidedNotifier)
    private readonly notifier: ActionDecidedNotifier,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    actionId,
    decision,
    adjustReason,
    via = "dashboard",
  }: DecideAiActionInput): Promise<AiActionDetailDTO> {
    const now = new Date();
    const found = await this.actions.findById(accountId, actionId);
    if (!found) throw aiActionNotFound();
    if (found.isExpired(now)) throw aiActionExpired();
    if (found.status !== "pending") throw aiActionNotPending();

    const isApproved = decision === "approved";
    const adjust = isApproved ? undefined : adjustReason;
    const decided = await this.actions.transition(
      accountId,
      actionId,
      ["pending"],
      {
        status: decision,
        decidedVia: via,
        decidedByUserId: userId,
        ...(isApproved && { asAdmin: userId, runAt: now }),
        ...(adjust && { decisionReason: adjust }),
        event: {
          type: "decided",
          detail: { decision, via, userId, ...(adjust && { adjust: true }) },
        },
      },
    );
    if (!decided) throw aiActionNotPending();
    this.logger.info(
      {
        accountId,
        userId,
        actionId,
        decision,
        adjust: Boolean(adjust),
        via,
        kind: decided.kind,
      },
      "ai action decided",
    );
    if (isApproved) {
      // The agent is told how it went, once it ran.
      await this.runs.ask({ accountId, id: actionId });
    } else {
      if (!adjust) await this.takeOver(decided, userId, via);
      await this.notifier.notify(accountId, actionId);
    }
    return readActionDetail(this.actions, accountId, actionId);
  }

  /** D17: what was refused goes to the user. Best effort: the no stands. */
  private async takeOver(
    action: AiAction,
    userId: string,
    via: AiActionVia,
  ): Promise<void> {
    const { accountId } = action;
    const assignee = { type: "user" as const, userId };
    const origin = { ...userOrigin(userId, via), aiActionId: action.id };
    try {
      if (action.chatId) {
        await this.work.assignChat(accountId, action.chatId, assignee, origin);
      }
      if (action.dealId) {
        await this.work.assignDeal(accountId, action.dealId, assignee, origin);
      }
    } catch (error) {
      this.logger.error(
        { err: error, accountId, actionId: action.id },
        "refused ai action: work not given to the user",
      );
    }
  }
}
