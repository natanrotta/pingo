import {
  type AccountEventType,
  channelsFor,
  type DeviceType,
  type PlatformFeature,
  readableEventTypes,
} from "@pingo/shared-types";
import type { AccountEventRecord } from "./event-message";

/** What the modules of a reader (an account, or the seat of a connection)
 *  show of the log. */
export class EventReader {
  readonly types: readonly AccountEventType[];
  readonly channels: readonly DeviceType[];

  constructor(modules: readonly PlatformFeature[]) {
    this.types = readableEventTypes(modules);
    this.channels = channelsFor(modules);
  }

  reads({ type, payload }: Pick<AccountEventRecord, "type" | "payload">) {
    return (
      this.types.includes(type) &&
      typeof payload === "object" &&
      payload !== null &&
      !Array.isArray(payload) &&
      (!("channel" in payload) || this.channels.includes(payload.channel))
    );
  }
}
