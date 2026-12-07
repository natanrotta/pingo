import { inject, injectable } from "tsyringe";
import type { ContactImportDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { contactImportNotFound } from "@modules/contacts/application/service/contact-errors";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";

/** One import of the account, as it is now. */
@injectable()
export class GetContactImportUseCase {
  constructor(
    @inject(DI_TOKENS.ContactImportsRepository)
    private readonly imports: IContactImportsRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<ContactImportDTO> {
    const found = await this.imports.findById(accountId, id);
    if (!found) throw contactImportNotFound();
    return found.toJSON();
  }
}
