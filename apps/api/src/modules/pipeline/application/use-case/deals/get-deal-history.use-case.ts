import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { AccountHistoryDTO } from "@pingo/shared-types";
import type { IAccountEventsRepository } from "@modules/activity/domain/repository/account-events-repository.interface";
import { historyLimit } from "@modules/activity/domain/value-object/history-limit";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface GetDealHistoryInput {
  accountId: string;
  dealId: string;
  limit?: number;
}

/** What happened to a deal, the newest first. */
@injectable()
export class GetDealHistoryUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.AccountEventsRepository)
    private readonly events: IAccountEventsRepository,
  ) {}

  async execute({
    accountId,
    dealId,
    limit,
  }: GetDealHistoryInput): Promise<AccountHistoryDTO> {
    if (!(await this.deals.findById(accountId, dealId))) throw dealNotFound();
    const events = await this.events.listByDeal(
      accountId,
      dealId,
      historyLimit(limit),
    );
    return { events: events.map((event) => event.toJSON()) };
  }
}
