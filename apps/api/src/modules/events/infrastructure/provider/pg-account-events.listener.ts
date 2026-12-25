import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountEventsListener } from "@modules/events/domain/provider/account-events-listener.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { PgIdListener } from "./pg-id-listener";

/** Written by the trigger `account_event_notify` of the account's log. */
const ACCOUNT_EVENTS_CHANNEL = "account_events";

/** `LISTEN` to the log of the accounts. */
@injectable()
export class PgAccountEventsListener
  extends PgIdListener
  implements IAccountEventsListener
{
  constructor(
    @inject(DI_TOKENS.LoggerProvider)
    logger: ILoggerProvider,
  ) {
    super(ACCOUNT_EVENTS_CHANNEL, logger);
  }
}
