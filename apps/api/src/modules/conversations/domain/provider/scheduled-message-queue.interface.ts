/**
 * Asks for the send of a scheduled message. One job per message and time: a
 * message moved to another time gets another job, and the job of the old time
 * finds it moved (or canceled, or sent) and does nothing.
 */
export interface IScheduledMessageQueue {
  /** The message is sent at `scheduledAt`. `runAt` is only for the job of
   *  that time asking for itself again, later. */
  sendAt(
    accountId: string,
    id: string,
    scheduledAt: Date,
    runAt?: Date,
  ): Promise<void>;
}
