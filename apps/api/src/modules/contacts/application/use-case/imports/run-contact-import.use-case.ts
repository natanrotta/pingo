import { inject, injectable } from "tsyringe";
import { ErrorCodes, type ContactImportCountersDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";
import {
  readContactImportFile,
  toImportRow,
} from "@modules/contacts/util/contact-import-file";
import { ImportContactsUseCase } from "../contacts/import-contacts.use-case";

/** Lines per batch: the progress moves once per batch. */
export const IMPORT_BATCH_ROWS = 100;
/** A turn stops starting batches after this long and asks for the next one,
 *  well under the time the queue gives a job. */
export const IMPORT_TURN_MS = 20_000;

export interface RunContactImportInput {
  accountId: string;
  id: string;
}

/**
 * A turn of an import (the `contact-import` job): reads its next lines in
 * batches through `ImportContactsUseCase` (the same rules as an import by the
 * API: found by e-mail, else phone; only what the contact lacks is filled)
 * until the file ends, the turn's time does, or it is canceled. Each batch is
 * counted once, from where the last one stopped, so a turn run twice (a
 * crash) never counts a line twice. Returns whether lines are left: the job
 * then asks for the next turn.
 *
 * Counted per line: `created`, `skipped` (no e-mail nor phone), `failed`
 * (an invalid e-mail or phone, or one another contact has) and `updated`
 * (all the rest: a contact found, or a line that repeated another).
 */
@injectable()
export class RunContactImportUseCase {
  constructor(
    @inject(DI_TOKENS.ContactImportsRepository)
    private readonly imports: IContactImportsRepository,
    @inject(ImportContactsUseCase)
    private readonly importContacts: ImportContactsUseCase,
  ) {}

  async execute(
    { accountId, id }: RunContactImportInput,
    now: () => number = Date.now,
  ): Promise<boolean> {
    const found = await this.imports.findById(accountId, id);
    if (!found?.isProcessing) return false;
    const file = await this.imports.findFile(accountId, id);
    const { headers, rows } = file
      ? readContactImportFile(file)
      : { headers: [], rows: [] };
    if (rows.length === 0) {
      await this.imports.finish(accountId, id, {
        status: "FAILED",
        errorCode: ErrorCodes.CONTACT_IMPORT_EMPTY,
      });
      return false;
    }

    const deadline = now() + IMPORT_TURN_MS;
    let from = found.processedRows;
    while (from < rows.length) {
      if (now() >= deadline) return true;
      const batch = rows.slice(from, from + IMPORT_BATCH_ROWS);
      const result = await this.importContacts.execute({
        accountId,
        rows: batch.map((cells) => toImportRow(headers, cells, found.mapping)),
        source: "IMPORT",
        // Every batch of the file is one mass operation.
        origin: { actor: null, source: "import", batchId: id },
      });
      const recorded = await this.imports.recordBatch(accountId, id, {
        from,
        rows: batch.length,
        counters: countersOf(batch.length, result),
      });
      // Canceled, or another run counted it: this one stops.
      if (!recorded) return false;
      from += batch.length;
    }
    await this.imports.finish(accountId, id, { status: "COMPLETED" });
    return false;
  }
}

const countersOf = (
  lines: number,
  result: Awaited<ReturnType<ImportContactsUseCase["execute"]>>,
): ContactImportCountersDTO => {
  const skipped = result.rejected.filter(
    ({ code }) => code === ErrorCodes.CONTACT_NEEDS_EMAIL_OR_PHONE,
  ).length;
  const failed = result.rejected.length - skipped;
  return {
    created: result.created,
    updated: lines - result.created - skipped - failed,
    skipped,
    failed,
  };
};
