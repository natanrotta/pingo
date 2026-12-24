import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldRolloutQueue } from "@modules/custom-fields/domain/provider/custom-field-rollout-queue.interface";
import type { IJobQueue } from "@shared/provider";

export const CUSTOM_FIELD_ROLLOUT_QUEUE = "custom-field-rollout";

export interface CustomFieldRolloutJob {
  accountId: string;
  templateId: string;
  /** The turns that failed in a row before this one (none when absent). */
  failures?: number;
}

@injectable()
export class JobCustomFieldRolloutQueue implements ICustomFieldRolloutQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  run(
    accountId: string,
    templateId: string,
    runAt?: Date,
    failures?: number,
  ): Promise<void> {
    const job: CustomFieldRolloutJob = {
      accountId,
      templateId,
      ...(failures ? { failures } : {}),
    };
    return this.queue.enqueue(CUSTOM_FIELD_ROLLOUT_QUEUE, job, {
      key: templateId,
      runAt,
    });
  }
}
