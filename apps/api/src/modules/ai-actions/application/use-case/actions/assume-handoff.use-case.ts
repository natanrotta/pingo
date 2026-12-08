import { inject, injectable } from "tsyringe";
import type { AiActionDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { userOrigin } from "@modules/ai-actions/domain/value-object/actor";
import { ConflictError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { CloseHandoffsUseCase } from "./close-handoffs.use-case";

export interface AssumeHandoffInput {
  accountId: string;
  userId: string;
  actionId: string;
}

export const aiActionNotFound = (): NotFoundError =>
  new NotFoundError(
    "Action not found",
    undefined,
    ErrorCodes.AI_ACTION_NOT_FOUND,
  );

/** "Assumir": the user becomes the assignee and the agent stops acting there. */
@injectable()
export class AssumeHandoffUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
    @inject(CloseHandoffsUseCase)
    private readonly closeHandoffs: CloseHandoffsUseCase,
  ) {}

  async execute({
    accountId,
    userId,
    actionId,
  }: AssumeHandoffInput): Promise<AiActionDetailDTO> {
    const action = await this.actions.findById(accountId, actionId);
    if (!action) throw aiActionNotFound();
    if (action.status !== "handoff_open") {
      throw new ConflictError(
        "This action does not wait for anyone any more",
        undefined,
        ErrorCodes.AI_ACTION_NOT_PENDING,
      );
    }
    const assignee = { type: "user" as const, userId };
    const origin = userOrigin(userId);
    // Giving the work to the user closes the handoff on its way; the call
    // below only matters when the user already was the assignee.
    if (action.chatId) {
      await this.work.assignChat(accountId, action.chatId, assignee, origin);
      await this.closeHandoffs.execute({
        accountId,
        target: { chatId: action.chatId },
        userId,
      });
    } else if (action.dealId) {
      await this.work.assignDeal(accountId, action.dealId, assignee, origin);
      await this.closeHandoffs.execute({
        accountId,
        target: { dealId: action.dealId },
        userId,
      });
    }
    const [current, events] = await Promise.all([
      this.actions.findById(accountId, actionId),
      this.actions.findEvents(accountId, actionId),
    ]);
    if (!current) throw aiActionNotFound();
    return current.toDetailJSON(events);
  }
}
