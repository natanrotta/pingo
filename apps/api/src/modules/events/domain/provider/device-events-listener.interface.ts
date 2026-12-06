/**
 * Tells, at once, that a device has new events, whoever wrote them. It can miss
 * some while it reconnects: `onListening` runs each time it (re)starts
 * listening, so whoever uses it can look once for what it missed.
 */
export interface IDeviceEventsListener {
  /** Returns how to stop. */
  subscribe(
    listener: (deviceId: string) => void,
    onListening?: () => void,
  ): () => void;
  shutdown(): Promise<void>;
}
