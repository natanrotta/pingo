-- AlterTable
ALTER TABLE "ai_action" ADD COLUMN     "decision_reason" TEXT,
ADD COLUMN     "expires_at" TIMESTAMP(3),
ADD COLUMN     "run_at" TIMESTAMP(3);

-- What only time changes: the sweep reads it every minute, of every account.
CREATE INDEX "ai_action_moving_idx" ON "ai_action"("status")
  WHERE "status" IN ('PENDING', 'APPROVED', 'EXECUTING');

-- What just ended: the sweep looks for a decision its agent was not told of.
CREATE INDEX "ai_action_settled_idx" ON "ai_action"("updated_at")
  WHERE "mode" = 'APPROVAL'
    AND "status" IN ('EXECUTED', 'FAILED', 'REFUSED', 'EXPIRED');

-- Who waits today was never told of a deadline: it counts from now. A row the
-- version before this one still creates has none, and counts from its creation.
UPDATE "ai_action" SET "expires_at" = now() + interval '72 hours'
WHERE "status" = 'PENDING';

-- "Approved" was also the name of what had run. It is not any more.
UPDATE "ai_action" a SET "status" = 'EXECUTED'
WHERE a."status" = 'APPROVED' AND EXISTS (
  SELECT 1 FROM "ai_action_event" e
  WHERE e."action_id" = a."id" AND e."type" = 'executed');
