import { inject, injectable } from "tsyringe";
import type { AiActionsSummaryDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";

/** How much waits for the user: the badge of the menu. */
@injectable()
export class GetAiSummaryUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
  ) {}

  async execute(accountId: string): Promise<AiActionsSummaryDTO> {
    return { pending: await this.actions.countPending(accountId) };
  }
}
