import type { Prisma } from "@generated/prisma/client";
import type { DeliveryClaim } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";

export const replayable = () => ({
  gt: new Date(Date.now() - 7 * 86400000 + 120000),
});

export function currentClaim({
  id,
  claimId,
  cycle,
  attempts,
  nextAttemptAt,
}: DeliveryClaim): Prisma.webhook_deliveryWhereInput {
  return {
    id,
    claim_id: claimId,
    cycle,
    status: "PENDING",
    attempts,
    next_attempt_at: nextAttemptAt,
  };
}
