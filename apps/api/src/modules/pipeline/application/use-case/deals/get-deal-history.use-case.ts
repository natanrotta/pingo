import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { AccountHistoryDTO } from "@pingo/shared-types";
import type { IAccountEventsRepository } from "@modules/activity/domain/repository/account-events-repository.interface";
import { historyLimit } from "@modules/activity/domain/value-object/history-limit";
import type { IDealNotesRepository } from "@modules/pipeline/domain/repository/deal-notes-repository.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface GetDealHistoryInput {
  accountId: string;
  dealId: string;
  limit?: number;
}

/** What happened to a deal, the newest first, with the notes written in it. */
@injectable()
export class GetDealHistoryUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.AccountEventsRepository)
    private readonly events: IAccountEventsRepository,
    @inject(DI_TOKENS.DealNotesRepository)
    private readonly notes: IDealNotesRepository,
  ) {}

  async execute({
    accountId,
    dealId,
    limit,
  }: GetDealHistoryInput): Promise<AccountHistoryDTO> {
    if (!(await this.deals.findById(accountId, dealId))) throw dealNotFound();
    const lines = await this.events.listByDeal(
      accountId,
      dealId,
      historyLimit(limit),
    );
    const events = lines.map((event) => event.toJSON());
    const notes = await this.notes.findByIds(
      accountId,
      dealId,
      events.flatMap((event) =>
        event.type === "deal.note_added" ? [event.payload.noteId] : [],
      ),
    );
    return {
      events,
      notes: Object.fromEntries(notes.map(({ id, text }) => [id, text])),
    };
  }
}
