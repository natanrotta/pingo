-- The same work can re-enter push in the same cycle after losing its URL.
BEGIN;
ALTER TABLE agent_work ADD COLUMN dispatch_id text;
ALTER TABLE webhook_delivery ADD COLUMN dispatch_id text;
COMMIT;
