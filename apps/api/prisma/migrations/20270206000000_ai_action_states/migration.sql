-- The states between a yes and what was done, and the ends that nobody clicks.
-- Alone: a value cannot be used in the transaction that adds it.
--
-- Only additions, but the version before this one cannot read a row in one of
-- these states, and never runs what was approved and still waits in the queue.
-- To go back to it, with this version stopped, first:
--   UPDATE "ai_action" a SET "status" = 'FAILED', "error" = 'interrupted'
--     WHERE a."status" = 'APPROVED' AND a."run_at" IS NOT NULL;
--   UPDATE "ai_action" SET "status" = 'FAILED', "error" = 'interrupted'
--     WHERE "status" IN ('EXECUTING', 'UNCONFIRMED');
--   UPDATE "ai_action" SET "status" = 'REFUSED'
--     WHERE "status" IN ('EXPIRED', 'CANCELLED');
--   UPDATE "ai_action" SET "status" = 'HANDOFF_ASSUMED'
--     WHERE "status" = 'HANDOFF_CLOSED';
ALTER TYPE "ai_action_status" ADD VALUE 'EXECUTING';
ALTER TYPE "ai_action_status" ADD VALUE 'UNCONFIRMED';
ALTER TYPE "ai_action_status" ADD VALUE 'EXPIRED';
ALTER TYPE "ai_action_status" ADD VALUE 'CANCELLED';
ALTER TYPE "ai_action_status" ADD VALUE 'HANDOFF_CLOSED';
