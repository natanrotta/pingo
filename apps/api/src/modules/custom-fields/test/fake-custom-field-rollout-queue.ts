import type { ICustomFieldRolloutQueue } from "@modules/custom-fields/domain/provider/custom-field-rollout-queue.interface";

/** What was asked for, in order. */
export class FakeCustomFieldRolloutQueue implements ICustomFieldRolloutQueue {
  readonly runs: {
    accountId: string;
    templateId: string;
    runAt?: Date;
    failures?: number;
  }[] = [];

  async run(
    accountId: string,
    templateId: string,
    runAt?: Date,
    failures?: number,
  ): Promise<void> {
    this.runs.push({
      accountId,
      templateId,
      ...(runAt && { runAt }),
      ...(failures && { failures }),
    });
  }
}
