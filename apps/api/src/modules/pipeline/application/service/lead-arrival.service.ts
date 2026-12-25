import { inject, injectable } from "tsyringe";
import type { AccountEventPayloads } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import { assigneeTarget } from "@modules/activity/domain/value-object/assignment";
import type { Deal } from "@modules/pipeline/domain/entity/deal.entity";
import type { PipelineWebhookConfig } from "@modules/pipeline/domain/entity/pipeline-webhook.entity";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { ILeadAssigneesRepository } from "@modules/pipeline/domain/repository/lead-assignees-repository.interface";
import { dealAssignedEvent } from "./deal-events";

export interface ArrivedLead {
  contactId: string;
  contactCreated: boolean;
  /** Null when the webhook makes no deal. */
  dealId: string | null;
  dealCreated: boolean;
}

type Assignment = AccountEventPayloads["lead.received"]["assignment"];

/**
 * Whose a lead is, and the event that tells it arrived. The assignee of the
 * webhook gets the deal made and one that was with nobody; a deal somebody
 * has is not taken from them. One that is off or left the account never stops
 * a lead: it is with nobody, and the event says so.
 */
@injectable()
export class LeadArrivalService {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.LeadAssigneesRepository)
    private readonly assignees: ILeadAssigneesRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
  ) {}

  /** The webhook's assignee while it can get leads, else nobody. */
  async assigneeFor({
    accountId,
    assignee,
  }: Pick<
    PipelineWebhookConfig,
    "accountId" | "assignee"
  >): Promise<AssigneeTarget> {
    return assignee && (await this.assignees.isAvailable(accountId, assignee))
      ? assignee
      : null;
  }

  async record(
    webhook: PipelineWebhookConfig,
    lead: ArrivedLead,
    available: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<void> {
    const { accountId, pipelineId } = webhook;
    await this.history.atomic(async () => {
      const { deal, isKept } = await this.dealOf(
        accountId,
        lead,
        available,
        origin,
      );
      const owner = lead.dealId
        ? assigneeTarget(deal?.assignee ?? null)
        : available;
      const assignment: Assignment = isKept
        ? "kept"
        : owner
          ? "assigned"
          : webhook.assignee
            ? "unavailable"
            : "none";
      await this.history.record({
        accountId,
        type: "lead.received",
        contactId: lead.contactId,
        dealId: deal?.id ?? null,
        pipelineId,
        assignee: owner,
        origin,
        payload: {
          webhookId: webhook.id,
          webhookName: webhook.name,
          contact: lead.contactCreated ? "created" : "reused",
          deal: lead.dealId ? (lead.dealCreated ? "created" : "reused") : null,
          assignment,
        },
      });
    });
  }

  /** The deal as it is with now. `isKept`: somebody had it before this lead. */
  private async dealOf(
    accountId: string,
    { dealId, dealCreated }: ArrivedLead,
    available: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<{ deal: Deal | null; isKept: boolean }> {
    if (!dealId) return { deal: null, isKept: false };
    if (dealCreated || !available) {
      const deal = await this.deals.findById(accountId, dealId);
      return { deal, isKept: !dealCreated && !!deal?.assignee };
    }
    const result = await this.deals.claimFree(accountId, dealId, available);
    if (!result) return { deal: null, isKept: false };
    const { deal, claimed } = result;
    if (claimed) {
      await this.history.record(
        dealAssignedEvent(accountId, deal, null, origin, new Date()),
      );
    }
    return { deal, isKept: !claimed && !!deal.assignee };
  }
}
