import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import {
  contactImportNotFound,
  contactImportRunning,
} from "@modules/contacts/application/service/contact-errors";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";

/** Removes an import from the history; the contacts it brought stay. One
 *  running is canceled first (409 `CONTACT_IMPORT_RUNNING`). */
@injectable()
export class DeleteContactImportUseCase {
  constructor(
    @inject(DI_TOKENS.ContactImportsRepository)
    private readonly imports: IContactImportsRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<void> {
    const found = await this.imports.findById(accountId, id);
    if (!found) throw contactImportNotFound();
    if (found.isProcessing) throw contactImportRunning();
    if (!(await this.imports.remove(accountId, id))) {
      // Started meanwhile.
      throw contactImportRunning();
    }
  }
}
