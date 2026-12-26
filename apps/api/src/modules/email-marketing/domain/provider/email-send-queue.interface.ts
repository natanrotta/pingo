/** One click on an e-mail, by MillionSend's id of it. */
export interface EmailClick {
  accountId: string;
  emailId: string;
  at: Date;
}

/**
 * Asks for the sends of the campaigns: nothing looks at the tables from time
 * to time, so every change that lets an account send (a campaign started or
 * resumed, a quota or a connection back) asks here. Asking twice is harmless:
 * one job waits per account, and a job checks the rows before it acts.
 */
export interface IEmailSendQueue {
  /** The account's e-mails go out at `runAt` (default: now), in turns of a
   *  batch, until the campaigns end or the day's quota does. */
  sendFor(accountId: string, runAt?: Date): Promise<void>;
  /** The campaign starts at its scheduled time. A job of an older date finds
   *  it moved (or unscheduled, or canceled) and does nothing. */
  startAt(campaignId: string, scheduledAt: Date): Promise<void>;
  /** A click is told at `runAt`, if it still is one by then. */
  tellClickAt(click: EmailClick, runAt: Date): Promise<void>;
}
