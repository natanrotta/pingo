CREATE TABLE "bulk_operation" (
    "id" TEXT PRIMARY KEY,
    "account_id" TEXT NOT NULL REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "user_id" TEXT,
    "agent_id" TEXT,
    "token_id" TEXT,
    "ai_action_id" TEXT UNIQUE,
    "kind" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "processed" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "failures" JSONB NOT NULL DEFAULT '[]',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "retry_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "seen_at" TIMESTAMP(3),
    CHECK (num_nonnulls("user_id", "agent_id", "token_id") = 1),
    CHECK (0 <= "failed" AND "failed" <= "processed" AND "processed" <= "total")
);
CREATE INDEX "bulk_operation_account_id_finished_at_created_at_idx" ON "bulk_operation" ("account_id","finished_at","created_at");
CREATE INDEX "bulk_operation_finished_at_idx" ON "bulk_operation" ("finished_at");

-- An invalidation only. Counts and failures are fetched after checking access.
CREATE FUNCTION notify_bulk_progress() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('live_events', json_build_object(
        'a', NEW.account_id, 't', 'bulk.progress', 'u', NEW.user_id, 'k', NEW.kind
    )::text);
    RETURN NEW;
END;
$$;
CREATE TRIGGER bulk_progress AFTER INSERT OR UPDATE OF processed, retry_at
ON bulk_operation FOR EACH ROW EXECUTE FUNCTION notify_bulk_progress();
