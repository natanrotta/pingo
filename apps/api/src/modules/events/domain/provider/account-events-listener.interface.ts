/**
 * Tells, at once, that an account has new events in its log
 * (`account_event`), whoever wrote them. As with the devices' events, it can
 * miss some while it reconnects: `onListening` runs each time it (re)starts
 * listening.
 */
export interface IAccountEventsListener {
  /** Returns how to stop. */
  subscribe(
    listener: (accountId: string) => void,
    onListening?: () => void,
  ): () => void;
  shutdown(): Promise<void>;
}
