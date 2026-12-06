import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** Out of the origin for good; the contact stays. */
@injectable()
export class DeleteDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<void> {
    if (!(await this.deals.delete(accountId, id))) throw dealNotFound();
  }
}
