-- The queue of an agent: what happened to what is its own, gathered by
-- subject and handed to it one work at a time.
--
-- Only additions: the version before this one creates and reads agents as
-- they are (every new column has a default) and never meets the new tables.

-- What wakes it. An agent already there hears what it always did, the answer
-- to what it asked for (`DEFAULT_AGENT_HEARS`), and nothing older than this.
ALTER TABLE "agent"
  ADD COLUMN "hears" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "hears_unassigned" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "hears_pipeline_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "hears_device_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "hears_since" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "confirms_done" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "queue_paused_at" TIMESTAMP(3),
  ADD COLUMN "queue_pause_reason" TEXT,
  ADD COLUMN "dead_in_a_row" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "brake_told_at" TIMESTAMP(3),
  ADD CONSTRAINT "agent_queue_pause_chk" CHECK (
    ("queue_paused_at" IS NULL) = ("queue_pause_reason" IS NULL)
    AND ("queue_pause_reason" IS NULL OR "queue_pause_reason" IN ('manual', 'failures', 'gone')));

CREATE TABLE "agent_work" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "event_count" INTEGER NOT NULL,
    "event_types" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "due_at" TIMESTAMP(3) NOT NULL,
    "gather_until" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "via" TEXT,
    "sent_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "error" TEXT,
    "summary" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_work_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "agent_work_subject_chk" CHECK (
      "subject_type" IN ('deal', 'contact', 'chat', 'action', 'batch')),
    CONSTRAINT "agent_work_status_chk" CHECK (
      "status" IN ('gathering', 'held', 'queued', 'sending', 'delivered', 'done', 'no_answer', 'failed', 'discarded')),
    -- Who has it in hands was given it, one way or the other.
    CONSTRAINT "agent_work_via_chk" CHECK (
      ("via" IS NULL OR "via" IN ('webhook', 'pull'))
      AND ("status" NOT IN ('sending', 'delivered') OR ("via" IS NOT NULL AND "sent_at" IS NOT NULL))
      AND ("status" <> 'delivered' OR "expires_at" IS NOT NULL))
);
-- A subject gathers in one work, and is with the agent in one work: what
-- comes while one is out waits in the other.
CREATE UNIQUE INDEX "agent_work_gathering_key" ON "agent_work"("agent_id", "subject_type", "subject_id")
  WHERE "status" IN ('gathering', 'held');
CREATE UNIQUE INDEX "agent_work_out_key" ON "agent_work"("agent_id", "subject_type", "subject_id")
  WHERE "status" IN ('sending', 'delivered');
-- The answer to a request is one work, however many times it is told.
CREATE UNIQUE INDEX "agent_work_action_key" ON "agent_work"("agent_id", "subject_id")
  WHERE "subject_type" = 'action';
-- What did not end yet, which is all that the queue and its sweep read; the
-- finished ones are most of the table.
CREATE INDEX "agent_work_open_idx" ON "agent_work"("agent_id", "due_at")
  WHERE "status" IN ('gathering', 'held', 'queued', 'sending', 'delivered');
CREATE INDEX "agent_work_expiring_idx" ON "agent_work"("expires_at") WHERE "status" = 'delivered';
-- The screen, and the works of the last hour (the brake).
CREATE INDEX "agent_work_agent_id_created_at_id_idx" ON "agent_work"("agent_id", "created_at" DESC, "id" DESC);
CREATE INDEX "agent_work_agent_id_sent_at_idx" ON "agent_work"("agent_id", "sent_at");
CREATE INDEX "agent_work_account_id_idx" ON "agent_work"("account_id");

CREATE TABLE "agent_work_event" (
    "work_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,

    CONSTRAINT "agent_work_event_pkey" PRIMARY KEY ("work_id", "event_id")
);
CREATE INDEX "agent_work_event_event_id_idx" ON "agent_work_event"("event_id");

ALTER TABLE "agent_work" ADD CONSTRAINT "agent_work_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agent_work" ADD CONSTRAINT "agent_work_agent_id_account_id_fkey"
  FOREIGN KEY ("agent_id", "account_id") REFERENCES "agent"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agent_work_event" ADD CONSTRAINT "agent_work_event_work_id_fkey"
  FOREIGN KEY ("work_id") REFERENCES "agent_work"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agent_work_event" ADD CONSTRAINT "agent_work_event_event_id_fkey"
  FOREIGN KEY ("event_id") REFERENCES "account_event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
