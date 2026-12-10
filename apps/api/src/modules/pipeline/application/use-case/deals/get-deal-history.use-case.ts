import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealHistoryDTO } from "@pingo/shared-types";
import type { ICrmEventsRepository } from "@modules/pipeline/domain/repository/crm-events-repository.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export const DEAL_HISTORY_DEFAULT_LIMIT = 100;
export const DEAL_HISTORY_MAX_LIMIT = 200;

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
    @inject(DI_TOKENS.CrmEventsRepository)
    private readonly events: ICrmEventsRepository,
  ) {}

  async execute({
    accountId,
    dealId,
    limit = DEAL_HISTORY_DEFAULT_LIMIT,
  }: GetDealHistoryInput): Promise<DealHistoryDTO> {
    if (!(await this.deals.findById(accountId, dealId))) throw dealNotFound();
    const events = await this.events.listByDeal(
      accountId,
      dealId,
      Math.min(Math.max(limit, 1), DEAL_HISTORY_MAX_LIMIT),
    );
    return { events: events.map((event) => event.toJSON()) };
  }
}
