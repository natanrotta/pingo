import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import {
  type ImportDealsResultDTO,
  MAX_CONTACTS_PER_BATCH,
} from "@pingo/shared-types";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import type { ImportDealsDTO } from "@modules/pipeline/application/dto/deal.dto";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export type ImportDealsInput = ImportDealsDTO & {
  accountId: string;
  pipelineId: string;
};

/** Contacts of the base into an origin, a new open deal each at the top of
 *  the stage: the ones picked, or the oldest `MAX_CONTACTS_PER_BATCH` a
 *  filter matches. One call, one transaction. */
@injectable()
export class ImportDealsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
  ) {}

  async execute(input: ImportDealsInput): Promise<ImportDealsResultDTO> {
    const { accountId, pipelineId, stageId } = input;
    const contactIds =
      "contactIds" in input
        ? input.contactIds
        : (
            await this.contacts.findAudience(
              accountId,
              {
                search: input.filter.search || undefined,
                tagIds: input.filter.tagIds?.length
                  ? input.filter.tagIds
                  : undefined,
                tagMatch: input.filter.tagMatch,
              },
              MAX_CONTACTS_PER_BATCH,
            )
          ).map(({ id }) => id);
    const created = await this.deals.importMany(
      accountId,
      pipelineId,
      stageId,
      contactIds,
    );
    if (created === null) throw pipelineNotFound();
    return { created };
  }
}
