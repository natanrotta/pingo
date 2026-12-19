import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { agentOrigin } from "@modules/ai-actions/domain/value-object/actor";
import type { CrmEventRecorder } from "@modules/pipeline/application/service/crm-event-recorder";
import { dealAssignedEvent } from "@modules/pipeline/application/service/deal-events";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export interface ClaimDealForAgentInput {
  accountId: string;
  dealId: string;
  /** The agent of the connection, already resolved. */
  agentId: string;
}

/**
 * The rule of every write an agent makes to a deal: a deal with nobody
 * becomes the agent's (the history gets `assigned`), its own deal is fine,
 * and one that is with the user or with another agent is refused.
 */
@injectable()
export class ClaimDealForAgentUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.CrmEventRecorder)
    private readonly history: CrmEventRecorder,
  ) {}

  async execute({
    accountId,
    dealId,
    agentId,
  }: ClaimDealForAgentInput): Promise<{ claimed: boolean }> {
    return this.history.atomic(async () => {
      const result = await this.deals.claimForAgent(accountId, dealId, agentId);
      if (!result) throw dealNotFound();
      const { deal, claimed } = result;
      const owner = deal.assignee;
      if (owner?.type !== "agent" || owner.id !== agentId) {
        throw new ForbiddenError(
          "This deal is with someone else",
          undefined,
          ErrorCodes.AGENT_NOT_ASSIGNEE,
        );
      }
      if (claimed) {
        await this.history.record(
          dealAssignedEvent(
            accountId,
            deal,
            { type: "agent", agentId },
            { to: owner, from: null },
            agentOrigin(agentId),
            new Date(),
          ),
        );
      }
      return { claimed };
    });
  }
}
