import { EventEmitter } from "node:events";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { PgListenConnection } from "./pg-listen-connection";

/** `LISTEN` to a channel whose notifications are an id. It opens with the
 *  first listener. */
export abstract class PgIdListener {
  private readonly emitter = new EventEmitter().setMaxListeners(0);
  private readonly connection: PgListenConnection;

  protected constructor(channel: string, logger: ILoggerProvider) {
    this.connection = new PgListenConnection(channel, logger, {
      notification: (id) => this.emitter.emit("event", id),
      listening: () => this.emitter.emit("listening"),
    });
  }

  subscribe(
    listener: (id: string) => void,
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
