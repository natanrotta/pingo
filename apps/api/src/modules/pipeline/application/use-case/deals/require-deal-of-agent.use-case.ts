import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { Deal } from "@modules/pipeline/domain/entity/deal.entity";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import {
  dealNotFound,
  dealOfNobody,
  dealOfSomeoneElse,
} from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface RequireDealOfAgentInput {
  accountId: string;
  dealId: string;
  agentId: string;
}

export const isDealOf = (
  { assignee }: Pick<Deal, "assignee">,
  agentId: string,
): boolean => assignee?.type === "agent" && assignee.id === agentId;

/**
 * The rule of every write an agent makes to a deal: it is its own. One with
 * nobody is taken first, with `deals_claim`; nothing is taken by writing in it.
 */
@injectable()
export class RequireDealOfAgentUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute({
    accountId,
    dealId,
    agentId,
  }: RequireDealOfAgentInput): Promise<void> {
    const deal = await this.deals.findById(accountId, dealId);
    if (!deal) throw dealNotFound();
    if (isDealOf(deal, agentId)) return;
    throw deal.assignee ? dealOfSomeoneElse() : dealOfNobody();
  }
}
