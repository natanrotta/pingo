import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { DEVICE_EVENTS_CHANNEL } from "@core/database/append-device-event";
import type { IDeviceEventsListener } from "@modules/events/domain/provider/device-events-listener.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { PgIdListener } from "./pg-id-listener";

/** `LISTEN` to the device log. */
@injectable()
export class PgDeviceEventsListener
  extends PgIdListener
  implements IDeviceEventsListener
{
  constructor(
    @inject(DI_TOKENS.LoggerProvider)
    logger: ILoggerProvider,
  ) {
    super(DEVICE_EVENTS_CHANNEL, logger);
  }
}
