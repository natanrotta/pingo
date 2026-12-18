import { CloseHandoffsUseCase } from "@modules/ai-actions/application/use-case/actions";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { AssigneeDTO } from "@pingo/shared-types";
import { agentNotFound } from "@modules/ai-actions/application/use-case/agents/agent-settings";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/ai-actions/domain/value-object/actor";
import type { CrmEventRecorder } from "@modules/pipeline/application/service/crm-event-recorder";
import { dealAssignedEvent } from "@modules/pipeline/application/service/deal-events";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export interface AssignDealInput {
  accountId: string;
  dealId: string;
  /** Null leaves it with nobody. */
  assignee: AssigneeTarget;
  origin: ChangeOrigin;
}

const isWith = (
  current: AssigneeDTO | null,
  target: AssigneeTarget,
): boolean =>
  target === null
    ? current === null
    : current?.type === target.type &&
      current.id === (target.type === "user" ? target.userId : target.agentId);

/**
 * Gives a deal to the account's user, to an agent (a live and active one) or
 * to nobody. The history gets `assigned` when the author took it for itself,
 * else `passed_on`, with the names of the moment; a deal already with the
 * target is left as it is, with no event.
 */
@injectable()
export class AssignDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.CrmEventRecorder)
    private readonly history: CrmEventRecorder,
    @inject(CloseHandoffsUseCase)
    private readonly handoffs: CloseHandoffsUseCase,
  ) {}

  async execute({
    accountId,
    dealId,
    assignee,
    origin,
  }: AssignDealInput): Promise<AssigneeDTO | null> {
    const deal = await this.deals.findById(accountId, dealId);
    if (!deal) throw dealNotFound();
    if (isWith(deal.assignee, assignee)) return deal.assignee;
    if (assignee?.type === "agent") {
      const agent = await this.agents.findById(accountId, assignee.agentId);
      if (!agent) throw agentNotFound();
      if (!agent.active) {
        throw new ForbiddenError(
          "This agent is turned off",
          undefined,
          ErrorCodes.AGENT_INACTIVE,
        );
      }
    }
    const updated = await this.history.atomic(async () => {
      const assignment = await this.deals.assign(accountId, dealId, assignee);
      if (!assignment) throw dealNotFound();
      const to = assignment.deal.assignee;
      // Someone else gave it to the same target meanwhile: theirs is the event.
      if (!assignment.changed) return assignment;
      await this.history.record(
        dealAssignedEvent(
          accountId,
          assignment.deal,
          assignee,
          { to, from: assignment.from },
          origin,
          new Date(),
        ),
      );
      return assignment;
    });
    if (updated.changed) {
      // The user took it: a handoff that waited for this deal is answered.
      if (assignee?.type === "user") {
        await this.handoffs.execute({
          accountId,
          target: { dealId },
          userId: assignee.userId,
        });
      }
    }
    return updated.deal.assignee;
  }
}
