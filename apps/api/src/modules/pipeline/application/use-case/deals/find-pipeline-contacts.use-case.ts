import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { PipelineContactsDTO } from "@pingo/shared-types";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";

/** Which of the contacts already have a deal in the origin: the import's
 *  "already here" mark. An origin of another account has none. */
@injectable()
export class FindPipelineContactsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute(input: {
    accountId: string;
    pipelineId: string;
    contactIds: string[];
  }): Promise<PipelineContactsDTO> {
    return {
      contactIds: await this.deals.contactsIn(
        input.accountId,
        input.pipelineId,
        input.contactIds,
      ),
    };
  }
}
