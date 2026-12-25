import { AsyncLocalStorage } from "node:async_hooks";
import { appendAccountEvents } from "@core/database/append-account-event";
import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import type { Prisma } from "@generated/prisma/client";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";

// Only deal writes and their history share this scope. No network calls or
// external jobs inside it. A failed history insert rolls back the change.
const scope = new AsyncLocalStorage<Prisma.TransactionClient>();
export const dealClient = () => scope.getStore() ?? prisma;
export function writeDeal<T>(
  run: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  const current = scope.getStore();
  return current ? run(current) : inTransaction(run);
}
export class PrismaDealHistory implements IDealHistory {
  atomic<T>(run: () => Promise<T>): Promise<T> {
    return writeDeal((tx) => scope.run(tx, run));
  }
  async record(events: NewAccountEvent | NewAccountEvent[]): Promise<void> {
    const tx = scope.getStore();
    if (!tx) throw new Error("A deal's event needs the deal's transaction");
    await appendAccountEvents(tx, events);
  }
}
