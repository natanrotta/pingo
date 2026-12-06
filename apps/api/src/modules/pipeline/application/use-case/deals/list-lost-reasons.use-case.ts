import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { LostReasonsDTO } from "@pingo/shared-types";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";

/** How many reasons the lost form suggests. */
const SUGGESTIONS = 8;

/** The account's latest lost reasons, for the lost form to suggest. */
@injectable()
export class ListLostReasonsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute(accountId: string): Promise<LostReasonsDTO> {
    return {
      reasons: await this.deals.recentLostReasons(accountId, SUGGESTIONS),
    };
  }
}
