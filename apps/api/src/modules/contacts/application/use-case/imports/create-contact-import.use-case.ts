import { inject, injectable } from "tsyringe";
import {
  CONTACT_IMPORT_MAX_ROWS,
  type ContactImportPreviewDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  contactImportEmpty,
  contactImportRunning,
  contactImportTooManyRows,
} from "@modules/contacts/application/service/contact-errors";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";
import {
  guessContactImportMapping,
  readContactImportFile,
} from "@modules/contacts/util/contact-import-file";

/** The lines shown to map the columns. */
export const PREVIEW_ROWS = 5;
/** The longest a file name is kept. */
const MAX_FILE_NAME = 200;

export interface CreateContactImportInput {
  accountId: string;
  fileName: string;
  file: Uint8Array;
}

/**
 * Keeps an uploaded CSV as an import waiting to start, and reads what the
 * screen needs to map its columns: their names, the first lines and a guess
 * of each. A file with no lines, or more than the limit, is refused; so is
 * one while another import runs. An earlier one uploaded and never started
 * is dropped.
 */
@injectable()
export class CreateContactImportUseCase {
  constructor(
    @inject(DI_TOKENS.ContactImportsRepository)
    private readonly imports: IContactImportsRepository,
  ) {}

  async execute({
    accountId,
    fileName,
    file,
  }: CreateContactImportInput): Promise<ContactImportPreviewDTO> {
    const { headers, rows } = readContactImportFile(file);
    if (headers.length === 0 || rows.length === 0) throw contactImportEmpty();
    if (rows.length > CONTACT_IMPORT_MAX_ROWS) {
      throw contactImportTooManyRows(rows.length, CONTACT_IMPORT_MAX_ROWS);
    }
    if (await this.imports.findProcessing(accountId)) {
      throw contactImportRunning();
    }

    await this.imports.discardPending(accountId);
    const created = await this.imports.create({
      accountId,
      fileName: fileName.trim().slice(0, MAX_FILE_NAME) || "contatos.csv",
      file,
      totalRows: rows.length,
    });
    return {
      import: created.toJSON(),
      headers,
      previewRows: rows.slice(0, PREVIEW_ROWS),
      detectedMapping: guessContactImportMapping(headers),
    };
  }
}
