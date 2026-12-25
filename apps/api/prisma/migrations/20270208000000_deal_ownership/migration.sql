-- Who gets the leads of an inbound webhook, and when a deal is stalled. Only
-- adds: the version before this one goes on with nobody and nothing told.
ALTER TABLE "pipeline_webhook"
  ADD COLUMN "assignee_user_id" TEXT,
  ADD COLUMN "assignee_agent_id" TEXT;
ALTER TABLE "pipeline_webhook"
  ADD CONSTRAINT "pipeline_webhook_assignee_user_id_fkey"
    FOREIGN KEY ("assignee_user_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "pipeline_webhook_assignee_agent_id_account_id_fkey"
    FOREIGN KEY ("assignee_agent_id", "account_id")
    REFERENCES "agent"("id", "account_id")
    ON DELETE NO ACTION ON UPDATE CASCADE,
  -- Hand-written: a member or an agent, never both.
  ADD CONSTRAINT "pipeline_webhook_assignee_chk"
    CHECK (num_nonnulls("assignee_user_id", "assignee_agent_id") <= 1);

ALTER TABLE "pipeline" ADD COLUMN "stalled_days" INTEGER;
-- Hand-written: `MAX_STALLED_DAYS`.
ALTER TABLE "pipeline" ADD CONSTRAINT "pipeline_stalled_days_chk"
  CHECK ("stalled_days" BETWEEN 1 AND 365);

ALTER TABLE "deal" ADD COLUMN "stalled_entered_at" TIMESTAMP(3);
