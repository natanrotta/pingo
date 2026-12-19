import { AsyncLocalStorage } from "node:async_hooks";
import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import type { Prisma, crm_event_type } from "@generated/prisma/client";
import type {
  CrmEventJob,
  DealTransaction,
} from "../../application/service/crm-event-recorder";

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
export class PrismaDealTransaction implements DealTransaction {
  atomic<T>(run: () => Promise<T>): Promise<T> {
    return writeDeal((tx) => scope.run(tx, run));
  }
  get active() {
    return !!scope.getStore();
  }
  async append(jobs: CrmEventJob[]) {
    const tx = scope.getStore();
    if (!tx) throw new Error("A deal transaction is required");
    if (jobs.length === 0) return;
    await tx.crm_event.createMany({
      data: jobs.map((job) => ({
        id: job.id,
        account_id: job.accountId,
        deal_id: job.dealId,
        contact_id: job.contactId,
        type: job.type.toUpperCase() as crm_event_type,
        actor_user_id: job.actorUserId,
        actor_agent_id: job.actorAgentId,
        source: job.source,
        ai_action_id: job.aiActionId,
        payload: job.payload as Prisma.InputJsonValue,
        occurred_at: new Date(job.occurredAt),
      })),
      skipDuplicates: true,
    });
  }
}
