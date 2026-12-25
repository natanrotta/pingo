import { inject, injectable } from "tsyringe";
import type { AiActionDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { ConflictError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { readActionDetail } from "./ai-action-detail";
import { aiActionNotFound, aiActionNotPending } from "./ai-action-errors";

export interface ReturnHandoffInput {
  accountId: string;
  userId: string;
  actionId: string;
}

/** "Devolver ao agente": nobody takes the handoff, and the chat or the deal
 *  goes on with the agent, which hears of it (`handoff.closed`). */
@injectable()
export class ReturnHandoffUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
  ) {}

  async execute({
    accountId,
    userId,
    actionId,
  }: ReturnHandoffInput): Promise<AiActionDetailDTO> {
    const action = await this.actions.findById(accountId, actionId);
    if (!action) throw aiActionNotFound();
    // With nobody there to go on, the customer would wait and no one would see.
    const agent = await this.agents.findById(accountId, action.agentId);
    if (!agent?.active) {
      throw new ConflictError(
        "This agent is turned off",
        undefined,
        ErrorCodes.AGENT_INACTIVE,
      );
    }
    const via = "dashboard" as const;
    const returned = await this.actions.transition(
      accountId,
      actionId,
      ["handoff_open"],
      {
        status: "handoff_closed",
        decidedVia: via,
        decidedByUserId: userId,
        event: { type: "closed", detail: { via, userId } },
      },
    );
    if (!returned) throw aiActionNotPending();
    return readActionDetail(this.actions, accountId, actionId);
  }
}
