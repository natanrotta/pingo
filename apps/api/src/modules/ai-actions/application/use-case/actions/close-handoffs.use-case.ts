import { inject, injectable } from "tsyringe";
import type { AiActionVia } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { userOrigin } from "@modules/ai-actions/domain/value-object/actor";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface CloseHandoffsInput {
  accountId: string;
  /** The chat or the deal the user became the assignee of. */
  target: { chatId: string } | { dealId: string };
  userId: string;
  via?: AiActionVia;
}

/**
 * The user took a chat or a deal: whatever handoff waited for it is answered,
 * however the user took it (Assumir, the selector, or by sending a message).
 * Best effort: taking the work never fails for the history's sake.
 */
@injectable()
export class CloseHandoffsUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    target,
    userId,
    via = "dashboard",
  }: CloseHandoffsInput): Promise<number> {
    try {
      const open = await this.actions.findOpenHandoffs(accountId, target);
      let closed = 0;
      for (const handoff of open) {
        const done = await this.actions.transition(
          accountId,
          handoff.id,
          ["handoff_open"],
          {
            status: "handoff_assumed",
            decidedVia: via,
            decidedByUserId: userId,
            event: { type: "assumed", detail: { via } },
          },
        );
        if (!done) continue;
        closed += 1;
        if (handoff.dealId) {
          await this.work.recordDealEvent(accountId, handoff.dealId, {
            type: "action_resolved",
            payload: { kind: handoff.kind, outcome: "assumed", via },
            origin: userOrigin(userId),
            aiActionId: handoff.id,
          });
        }
      }
      return closed;
    } catch (error) {
      this.logger.error(
        { err: error, accountId, target },
        "open handoffs not closed",
      );
      return 0;
    }
  }
}
