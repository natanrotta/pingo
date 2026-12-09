-- Three reads that had no index of their own and would only weigh with volume. All three
-- are partial (hand-written: Prisma has no WHERE on an index), so they stay small.
-- Rollback: DROP INDEX "chat_assignee_user_idx", "deal_assignee_user_idx",
-- "crm_event_stage_moved_idx".

-- The inbox filtered by "with a person" (`assignee_user_id IS NOT NULL`), newest first.
CREATE INDEX "chat_assignee_user_idx"
  ON "chat"("account_id", "last_message_at" DESC, "id" DESC)
  WHERE "assignee_user_id" IS NOT NULL AND "deleted_at" IS NULL;

-- The deals "with a person", by pipeline.
CREATE INDEX "deal_assignee_user_idx"
  ON "deal"("account_id", "pipeline_id")
  WHERE "assignee_user_id" IS NOT NULL;

-- The pipeline report: the stage moves of an account in a period.
CREATE INDEX "crm_event_stage_moved_idx"
  ON "crm_event"("account_id", "occurred_at")
  WHERE "type" = 'STAGE_MOVED';
