import { inject, injectable } from "tsyringe";
import {
  CONTACT_IMPORT_IDENTIFIER_FIELDS,
  ErrorCodes,
  type ContactImportDTO,
  type ContactImportField,
  type ContactImportMappingDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  contactImportInvalidMapping,
  contactImportNotFound,
  contactImportNotPending,
} from "@modules/contacts/application/service/contact-errors";
import type { IContactImportQueue } from "@modules/contacts/domain/provider/contact-import-queue.interface";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";
import { readContactImportFile } from "@modules/contacts/util/contact-import-file";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface StartContactImportInput {
  accountId: string;
  id: string;
  mapping: ContactImportMappingDTO;
}

/**
 * Starts reading a waiting import with the columns mapped by the screen:
 * every column must be the file's, a field is filled by one column at most,
 * and an e-mail or a phone must be mapped (a contact is found by them). The
 * lines are then read in the background; a job that cannot be asked for
 * fails the import, so it never waits forever.
 */
@injectable()
export class StartContactImportUseCase {
  constructor(
    @inject(DI_TOKENS.ContactImportsRepository)
    private readonly imports: IContactImportsRepository,
    @inject(DI_TOKENS.ContactImportQueue)
    private readonly queue: IContactImportQueue,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    id,
    mapping,
  }: StartContactImportInput): Promise<ContactImportDTO> {
    const found = await this.imports.findById(accountId, id);
    if (!found) throw contactImportNotFound();
    if (!found.isPending) throw contactImportNotPending();
    const file = await this.imports.findFile(accountId, id);
    if (!file) throw contactImportNotPending();
    this.check(mapping, readContactImportFile(file).headers);

    const started = await this.imports.start(accountId, id, mapping);
    if (!started) throw contactImportNotPending();
    try {
      await this.queue.run(accountId, id);
    } catch (error) {
      this.logger.error(
        {
          service: "contact-import",
          importId: id,
          error: error instanceof Error ? error.name : "unknown",
        },
        "the import was not asked for",
      );
      await this.imports.finish(accountId, id, {
        status: "FAILED",
        errorCode: ErrorCodes.INTERNAL_ERROR,
      });
      throw error;
    }
    return started.toJSON();
  }

  private check(mapping: ContactImportMappingDTO, headers: string[]): void {
    const columns = new Set(headers);
    const fields = new Set<ContactImportField>();
    for (const [column, field] of Object.entries(mapping)) {
      if (!columns.has(column)) {
        throw contactImportInvalidMapping(`Unknown column "${column}"`);
      }
      if (fields.has(field)) {
        throw contactImportInvalidMapping(`Field "${field}" mapped twice`);
      }
      fields.add(field);
    }
    if (!CONTACT_IMPORT_IDENTIFIER_FIELDS.some((field) => fields.has(field))) {
      throw contactImportInvalidMapping("Map an e-mail or a phone");
    }
  }
}
