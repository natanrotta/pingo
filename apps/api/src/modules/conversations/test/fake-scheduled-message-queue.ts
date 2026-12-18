import type { IScheduledMessageQueue } from "@modules/conversations/domain/provider/scheduled-message-queue.interface";

/** Records what was asked of the queue; nothing runs. */
export class FakeScheduledMessageQueue implements IScheduledMessageQueue {
  readonly asked: { id: string; scheduledAt: Date; runAt?: Date }[] = [];

  sendAt = vi.fn(
    async (_accountId: string, id: string, scheduledAt: Date, runAt?: Date) => {
      this.asked.push({ id, scheduledAt, ...(runAt ? { runAt } : {}) });
    },
  );
}
