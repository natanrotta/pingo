-- The account's own webhooks, and one table of deliveries for the three
-- destinations: a URL of a device, a webhook of the account, an agent.
--
-- Only additions: the version before this one reads and writes the deliveries
-- of the devices as they are, and never meets a row of another destination
-- (it always asks by device).

-- What the relay finds by, and `events_list` reads by.
CREATE UNIQUE INDEX "account_event_account_id_seq_key" ON "account_event"("account_id", "seq");
CREATE INDEX "account_event_unnumbered_idx" ON "account_event"("account_id", "ordinal") WHERE "seq" IS NULL;
CREATE INDEX "account_event_batch_idx" ON "account_event"("account_id", "batch_id", "seq")
  WHERE "batch_id" IS NOT NULL;

-- Who listens is told which accounts have new events, once per statement.
CREATE FUNCTION public.notify_account_events() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM pg_notify('account_events', account_id)
  FROM (SELECT DISTINCT account_id FROM new_events) AS accounts;
  RETURN NULL;
END $$;
CREATE TRIGGER "account_event_notify" AFTER INSERT ON "account_event"
  REFERENCING NEW TABLE AS new_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.notify_account_events();

-- A mass operation somebody listens to, until it goes quiet.
CREATE TABLE "account_event_batch" (
    "account_id" TEXT NOT NULL,
    "batch_id" TEXT NOT NULL,
    "from_seq" INTEGER NOT NULL,
    "last_seq" INTEGER NOT NULL,
    "due_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_event_batch_pkey" PRIMARY KEY ("account_id", "batch_id")
);
CREATE INDEX "account_event_batch_due_at_idx" ON "account_event_batch"("due_at");
ALTER TABLE "account_event_batch" ADD CONSTRAINT "account_event_batch_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "account_webhook" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "sealed_secret" TEXT NOT NULL,
    "event_types" TEXT[] NOT NULL,
    "pipeline_ids" TEXT[] NOT NULL,
    "listens_since" TIMESTAMP(3) NOT NULL,
    "paused_at" TIMESTAMP(3),
    "pause_reason" TEXT,
    "dead_in_a_row" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_webhook_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "account_webhook_pause_chk" CHECK (
      ("paused_at" IS NULL) = ("pause_reason" IS NULL)
      AND ("pause_reason" IS NULL OR "pause_reason" IN ('manual', 'failures', 'gone')))
);
CREATE INDEX "account_webhook_account_id_created_at_idx" ON "account_webhook"("account_id", "created_at");
ALTER TABLE "account_webhook" ADD CONSTRAINT "account_webhook_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Last: it holds the deliveries of the devices until the commit. They are kept
-- seven days, so the checks and the indexes read a small table.
ALTER TABLE "webhook_delivery"
  ALTER COLUMN "device_id" DROP NOT NULL,
  ALTER COLUMN "hook" DROP NOT NULL,
  ADD COLUMN "account_webhook_id" TEXT,
  ADD COLUMN "agent_id" TEXT,
  ADD COLUMN "event_id" TEXT,
  ADD CONSTRAINT "webhook_delivery_destination_chk" CHECK (
    num_nonnulls("device_id", "account_webhook_id", "agent_id") = 1
    AND ("hook" IS NULL) = ("account_webhook_id" IS NOT NULL)
    AND ("event_id" IS NULL) = ("device_id" IS NOT NULL)),
  ADD CONSTRAINT "webhook_delivery_account_webhook_id_fkey"
    FOREIGN KEY ("account_webhook_id") REFERENCES "account_webhook"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "webhook_delivery_agent_id_fkey"
    FOREIGN KEY ("agent_id") REFERENCES "agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "webhook_delivery_account_webhook_id_event_id_key" ON "webhook_delivery"("account_webhook_id", "event_id");
CREATE UNIQUE INDEX "webhook_delivery_agent_id_event_id_key" ON "webhook_delivery"("agent_id", "event_id");
CREATE INDEX "webhook_delivery_account_webhook_id_status_event_seq_idx" ON "webhook_delivery"("account_webhook_id", "status", "event_seq");
CREATE INDEX "webhook_delivery_agent_id_status_hook_event_seq_idx" ON "webhook_delivery"("agent_id", "status", "hook", "event_seq");
