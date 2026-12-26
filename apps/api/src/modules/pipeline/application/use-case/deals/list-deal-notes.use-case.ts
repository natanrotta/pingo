import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealNoteDTO } from "@pingo/shared-types";
import type { IDealNotesRepository } from "@modules/pipeline/domain/repository/deal-notes-repository.interface";

export interface ListDealNotesInput {
  accountId: string;
  dealIds: string[];
  limit: number;
}

/** The last notes of some deals together, the newest first; none of a deal
 *  that is not the account's. */
@injectable()
export class ListDealNotesUseCase {
  constructor(
    @inject(DI_TOKENS.DealNotesRepository)
    private readonly notes: IDealNotesRepository,
  ) {}

  async execute({
    accountId,
    dealIds,
    limit,
  }: ListDealNotesInput): Promise<DealNoteDTO[]> {
    const notes = await this.notes.listByDeals(accountId, dealIds, limit);
    return notes.map((note) => note.toJSON());
  }
}
