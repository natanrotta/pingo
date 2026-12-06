import { EventEmitter } from "node:events";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { DEVICE_EVENTS_CHANNEL } from "@core/database/append-device-event";
import type { IDeviceEventsListener } from "@modules/events/domain/provider/device-events-listener.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { PgListenConnection } from "./pg-listen-connection";

/** `LISTEN` to the device log. It opens with the first listener. */
@injectable()
export class PgDeviceEventsListener implements IDeviceEventsListener {
  private readonly emitter = new EventEmitter().setMaxListeners(0);
  private readonly connection: PgListenConnection;

  constructor(
    @inject(DI_TOKENS.LoggerProvider)
    logger: ILoggerProvider,
  ) {
    this.connection = new PgListenConnection(DEVICE_EVENTS_CHANNEL, logger, {
      notification: (deviceId) => this.emitter.emit("event", deviceId),
      listening: () => this.emitter.emit("listening"),
    });
  }

  subscribe(
    listener: (deviceId: string) => void,
    onListening?: () => void,
  ): () => void {
    this.emitter.on("event", listener);
    if (onListening) this.emitter.on("listening", onListening);
    this.connection.start();
    return () => {
      this.emitter.off("event", listener);
      if (onListening) this.emitter.off("listening", onListening);
    };
  }

  async shutdown(): Promise<void> {
    await this.connection.stop();
  }
}
