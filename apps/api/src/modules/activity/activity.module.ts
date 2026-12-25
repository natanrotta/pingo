import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountEventsRepository } from "@modules/activity/domain/repository/account-events-repository.interface";
import { PrismaAccountEventsRepository } from "@modules/activity/infrastructure/repository/prisma-account-events.repository";

/** DI wiring for the account's log. It has no route of its own: a history is
 *  read under the deal or the contact it is of. */
export function registerActivityModule(container: DependencyContainer): void {
  container.registerSingleton<IAccountEventsRepository>(
    DI_TOKENS.AccountEventsRepository,
    PrismaAccountEventsRepository,
  );
}
