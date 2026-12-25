import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import { dealAssignedEvent } from "@modules/pipeline/application/service/deal-events";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import {
  dealNotFound,
  dealOfSomeoneElse,
} from "@modules/pipeline/domain/value-object/pipeline-errors";
import { isDealOf } from "./require-deal-of-agent.use-case";

export interface ClaimDealForAgentInput {
  accountId: string;
  dealId: string;
  /** The agent of the connection, already resolved. */
  agentId: string;
  origin: ChangeOrigin;
}

/**
 * An agent takes a deal that is with nobody (`deals_claim`): the history gets
 * `deal.assigned`. Its own is left as it is, and one with somebody else is
 * refused.
 */
@injectable()
export class ClaimDealForAgentUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
  ) {}

  async execute({
    accountId,
    dealId,
    agentId,
    origin,
  }: ClaimDealForAgentInput): Promise<{ claimed: boolean }> {
    return this.history.atomic(async () => {
      const result = await this.deals.claimFree(accountId, dealId, {
        type: "agent",
        agentId,
      });
      if (!result) throw dealNotFound();
      const { deal, claimed } = result;
      if (!isDealOf(deal, agentId)) throw dealOfSomeoneElse();
      if (claimed) {
        await this.history.record(
          dealAssignedEvent(accountId, deal, null, origin, new Date()),
        );
      }
      return { claimed };
    });
  }
}
