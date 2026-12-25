-- A message an agent schedules, and one that is called off when the person answers first.
--
-- The version before this one reads only what a member scheduled. To go back to it, first
-- delete what agents did: DELETE FROM "scheduled_message" WHERE "created_by_agent_id" IS NOT NULL;
-- and DROP TRIGGER "scheduled_message_reply" ON "account_event";
ALTER TABLE "scheduled_message"
  ALTER COLUMN "created_by_user_id" DROP NOT NULL,
  ADD COLUMN "created_by_agent_id" TEXT,
  ADD COLUMN "ai_action_id" TEXT,
  ADD COLUMN "cancel_on_reply" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_author_chk"
  CHECK (num_nonnulls("created_by_user_id", "created_by_agent_id") = 1);

CREATE INDEX "scheduled_message_account_id_created_by_agent_id_idx" ON "scheduled_message"("account_id", "created_by_agent_id");

ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_created_by_agent_id_account_id_fkey" FOREIGN KEY ("created_by_agent_id", "account_id") REFERENCES "agent"("id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Whoever saved the message (the connector or the API) told it in the log, in the same
-- transaction: so what waited is called off there, for every channel. One that is being sent
-- is left alone.
CREATE FUNCTION public.cancel_scheduled_on_reply() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  WITH gone AS (
    UPDATE scheduled_message SET status = 'CANCELED', updated_at = CURRENT_TIMESTAMP
    WHERE chat_id = NEW.chat_id AND account_id = NEW.account_id
      AND status = 'SCHEDULED' AND cancel_on_reply AND claimed_at IS NULL
    RETURNING *
  ), told AS (
    INSERT INTO account_event (id, account_id, type, contact_id, chat_id, source, ai_action_id,
      assignee_user_id, assignee_agent_id, payload, occurred_at)
    SELECT gen_random_uuid()::text, g.account_id, 'scheduled_message.canceled', NEW.contact_id,
      g.chat_id, 'system', g.ai_action_id, NEW.assignee_user_id, NEW.assignee_agent_id,
      jsonb_build_object(
        'chatId', g.chat_id, 'channel', NEW.payload->>'channel', 'deviceId', g.device_id,
        'isGroup', (NEW.payload->>'isGroup')::boolean, 'scheduledMessageId', g.id,
        'scheduledAt', to_char(g.scheduled_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'author', CASE WHEN a.id IS NULL
          THEN jsonb_build_object('type', 'user', 'id', g.created_by_user_id)
          ELSE jsonb_build_object('type', 'agent', 'id', a.id, 'name', a.name) END,
        'reason', 'replied'),
      CURRENT_TIMESTAMP
    FROM gone g LEFT JOIN agent a ON a.id = g.created_by_agent_id
  )
  INSERT INTO ai_action_event (account_id, action_id, type, detail)
  SELECT g.account_id, x.id, 'message_canceled', '{"reason": "replied"}'::jsonb
  FROM gone g JOIN ai_action x ON x.id = g.ai_action_id AND x.account_id = g.account_id;
  RETURN NULL;
END $$;

CREATE TRIGGER "scheduled_message_reply" AFTER INSERT ON "account_event"
  FOR EACH ROW WHEN (NEW.type = 'chat.message_received')
  EXECUTE FUNCTION public.cancel_scheduled_on_reply();
