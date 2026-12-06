import type { IDeviceEventsListener } from "@modules/events/domain/provider/device-events-listener.interface";

/** `emit` and `listen` play Postgres. */
export class FakeDeviceEventsListener implements IDeviceEventsListener {
  private readonly listeners = new Set<(deviceId: string) => void>();
  private readonly listening = new Set<() => void>();

  get size(): number {
    return this.listeners.size;
  }

  emit(deviceId: string): void {
    for (const listener of this.listeners) listener(deviceId);
  }

  /** The connection (re)starts listening. */
  listen(): void {
    for (const onListening of this.listening) onListening();
  }

  subscribe(
    listener: (deviceId: string) => void,
    onListening?: () => void,
  ): () => void {
    this.listeners.add(listener);
    if (onListening) this.listening.add(onListening);
    return () => {
      this.listeners.delete(listener);
      if (onListening) this.listening.delete(onListening);
    };
  }

  async shutdown(): Promise<void> {
    this.listeners.clear();
    this.listening.clear();
  }
}
