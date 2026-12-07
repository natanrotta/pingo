import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IContactImportQueue } from "@modules/contacts/domain/provider/contact-import-queue.interface";
import type { IJobQueue } from "@shared/provider";

export const CONTACT_IMPORT_QUEUE = "contact-import";

export interface ContactImportJob {
  accountId: string;
  importId: string;
  /** The turns that failed in a row before this one (none when absent). */
  failures?: number;
}

@injectable()
export class JobContactImportQueue implements IContactImportQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  run(
    accountId: string,
    importId: string,
    runAt?: Date,
    failures?: number,
  ): Promise<void> {
    const job: ContactImportJob = {
      accountId,
      importId,
      ...(failures ? { failures } : {}),
    };
    return this.queue.enqueue(CONTACT_IMPORT_QUEUE, job, {
      key: importId,
      runAt,
    });
  }
}
