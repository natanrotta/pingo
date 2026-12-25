import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldErasureQueue } from "@modules/custom-fields/domain/provider/custom-field-erasure-queue.interface";
import type { IJobQueue } from "@shared/provider";

export const CUSTOM_FIELD_ERASURE_QUEUE = "custom-field-erasure";

export interface CustomFieldErasureJob {
  accountId: string;
  templateId: string;
}

@injectable()
export class JobCustomFieldErasureQueue implements ICustomFieldErasureQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  run(accountId: string, templateId: string, runAt?: Date): Promise<void> {
    const job: CustomFieldErasureJob = { accountId, templateId };
    return this.queue.enqueue(CUSTOM_FIELD_ERASURE_QUEUE, job, {
      key: templateId,
      runAt,
    });
  }
}
