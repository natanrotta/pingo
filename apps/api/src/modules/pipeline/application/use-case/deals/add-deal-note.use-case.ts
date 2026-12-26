import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealNoteDTO } from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { CreateDealNoteDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealNoteAddedEvent } from "@modules/pipeline/application/service/deal-events";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import type { IDealNotesRepository } from "@modules/pipeline/domain/repository/deal-notes-repository.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface AddDealNoteInput extends CreateDealNoteDTO {
  accountId: string;
  dealId: string;
  origin: ChangeOrigin;
}

/** Writes in the deal, as the author of the change. */
@injectable()
export class AddDealNoteUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.DealNotesRepository)
    private readonly notes: IDealNotesRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
  ) {}

  async execute({
    accountId,
    dealId,
    text,
    origin,
  }: AddDealNoteInput): Promise<DealNoteDTO> {
    return this.history.atomic(async () => {
      const deal = await this.deals.findById(accountId, dealId);
      if (!deal) throw dealNotFound();
      const note = await this.notes.create(accountId, {
        dealId,
        author: origin.actor,
        text,
      });
      const dto = note.toJSON();
      await this.history.record(
        dealNoteAddedEvent(
          accountId,
          deal,
          dto.id,
          origin,
          new Date(dto.createdAt),
        ),
      );
      return dto;
    });
  }
}
