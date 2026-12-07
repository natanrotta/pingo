import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import { assertAccountTags } from "@modules/contacts/application/service/contact-input";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { CreateDealDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import { lostReasonLabel } from "@modules/pipeline/application/service/lost-reason-label";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import {
  dealNotFound,
  pipelineNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface CreateDealInput extends CreateDealDTO {
  accountId: string;
  pipelineId: string;
}

/** A contact into an origin (one more deal when it has some there already),
 *  with its value and description, at the top of the stage picked; won or lost, at
 *  the top of Concluído, reopening in that stage. A lost one keeps the label
 *  of the account's reason picked. */
@injectable()
export class CreateDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.TagsRepository)
    private readonly tags: ITagsRepository,
    @inject(DI_TOKENS.LostReasonsRepository)
    private readonly reasons: ILostReasonsRepository,
  ) {}

  async execute({
    accountId,
    pipelineId,
    contactId,
    stageId,
    status,
    lostReasonId,
    tagIds,
    valueCents,
    description,
  }: CreateDealInput): Promise<DealCardDTO> {
    await assertAccountTags(this.tags, accountId, tagIds);
    const lostReason = await lostReasonLabel(
      this.reasons,
      accountId,
      status,
      lostReasonId,
    );
    const deal = await this.deals.create(accountId, {
      pipelineId,
      stageId,
      contactId,
      tagIds,
      valueCents,
      description,
      close: status === "OPEN" ? undefined : { status, lostReason },
    });
    if (!deal) throw pipelineNotFound();
    const card = await this.deals.findCard(accountId, deal.id);
    // Removed right after it was made: gone for the caller too.
    if (!card) throw dealNotFound();
    return dealCardDTO(card);
  }
}
