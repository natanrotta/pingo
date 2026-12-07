import type { IContactImportQueue } from "@modules/contacts/domain/provider/contact-import-queue.interface";

/** Keeps what was asked for, in order. */
export class FakeContactImportQueue implements IContactImportQueue {
  readonly runs: Array<{
    accountId: string;
    importId: string;
    runAt?: Date;
    failures?: number;
  }> = [];
  failNext = false;

  async run(
    accountId: string,
    importId: string,
    runAt?: Date,
    failures?: number,
  ): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("queue down");
    }
    this.runs.push({
      accountId,
      importId,
      ...(runAt ? { runAt } : {}),
      ...(failures ? { failures } : {}),
    });
  }
}
