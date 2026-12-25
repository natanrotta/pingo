import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface CancelAgentRequestsInput {
  accountId: string;
  /** Who turned the agent off, or deleted it. */
  userId: string;
  agentId: string;
}

const PAGE = 100;

/** An agent that was turned off or deleted would never run what waits for a
 *  yes: its requests are cancelled. Its handoffs stay: somebody still waits
 *  for a person there. */
@injectable()
export class CancelAgentRequestsUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    agentId,
  }: CancelAgentRequestsInput): Promise<void> {
    let cancelled = 0;
    for (;;) {
      const { items, hasMore } = await this.actions.list(accountId, {
        open: true,
        statuses: ["pending"],
        agentIds: [agentId],
        limit: PAGE,
      });
      for (const { id } of items) {
        const done = await this.actions.transition(accountId, id, ["pending"], {
          status: "cancelled",
          origin: userOrigin(userId),
          event: { type: "cancelled", detail: { by: "agent_off", userId } },
        });
        if (done) cancelled += 1;
      }
      if (!hasMore) break;
    }
    if (cancelled > 0) {
      this.logger.info(
        { accountId, userId, agentId, cancelled },
        "requests of an agent cancelled",
      );
    }
  }
}
