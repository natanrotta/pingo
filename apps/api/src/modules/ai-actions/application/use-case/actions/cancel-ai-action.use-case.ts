import { inject, injectable } from "tsyringe";
import type { AiActionDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { agentOrigin } from "@modules/activity/domain/value-object/actor";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { readActionDetail } from "./ai-action-detail";
import { aiActionNotFound, aiActionNotPending } from "./ai-action-errors";

export interface CancelAiActionInput {
  accountId: string;
  agentId: string;
  actionId: string;
}

/** The agent gives up what it asked for, or the handoff it opened, while
 *  nobody answered it. It knows already: nothing comes to its queue. */
@injectable()
export class CancelAiActionUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    agentId,
    actionId,
  }: CancelAiActionInput): Promise<AiActionDetailDTO> {
    const action = await this.actions.findById(accountId, actionId);
    // The same answer for "not yours" and "does not exist".
    if (action?.agentId !== agentId) throw aiActionNotFound();
    const isHandoff = action.mode === "handoff";
    const cancelled = await this.actions.transition(
      accountId,
      actionId,
      [isHandoff ? "handoff_open" : "pending"],
      {
        status: isHandoff ? "handoff_closed" : "cancelled",
        origin: agentOrigin(agentId),
        event: { type: "cancelled", detail: { by: "agent" } },
      },
    );
    if (!cancelled) throw aiActionNotPending();
    this.logger.info(
      { accountId, agentId, actionId },
      "ai action cancelled by its agent",
    );
    return readActionDetail(this.actions, accountId, actionId);
  }
}
