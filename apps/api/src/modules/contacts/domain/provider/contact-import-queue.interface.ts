/**
 * Asks for the next turn of an import. Asking twice is harmless: one job
 * waits per import, and a turn checks the row before it acts.
 */
export interface IContactImportQueue {
  /** Reads the next lines of the import at `runAt` (default: now).
   *  `failures`: the turns of it that failed in a row before this one. */
  run(
    accountId: string,
    importId: string,
    runAt?: Date,
    failures?: number,
  ): Promise<void>;
}
