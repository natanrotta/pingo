import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";

/** How long an uploaded file waits for its mapping before it is dropped: the
 *  daily run takes the ones older than this, so one lives a day more at most. */
export const PENDING_IMPORT_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * System-triggered (the daily tasks): drops the files uploaded and never
 * started, so a customer's contacts do not stay at rest with nothing to do.
 */
@injectable()
export class DiscardStaleContactImportsUseCase {
  constructor(
    @inject(DI_TOKENS.ContactImportsRepository)
    private readonly imports: IContactImportsRepository,
  ) {}

  execute(now: number = Date.now()): Promise<number> {
    return this.imports.discardStalePendingInternal(
      new Date(now - PENDING_IMPORT_TTL_MS),
    );
  }
}
