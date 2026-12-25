import type { ICustomFieldErasureQueue } from "@modules/custom-fields/domain/provider/custom-field-erasure-queue.interface";

/** What was asked for, in order. */
export class FakeCustomFieldErasureQueue implements ICustomFieldErasureQueue {
  readonly runs: { accountId: string; templateId: string; runAt?: Date }[] = [];

  async run(
    accountId: string,
    templateId: string,
    runAt?: Date,
  ): Promise<void> {
    this.runs.push({ accountId, templateId, ...(runAt && { runAt }) });
  }
}
