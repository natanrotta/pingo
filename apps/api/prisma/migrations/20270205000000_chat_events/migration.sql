-- What happens in a conversation, in the log of the account: its messages,
-- here; the name and the photo of a group, in the next migration; and the index
-- of what the daily task deletes, in the last one. (Its deletion is written by
-- the API, which knows who asked for it.) They are three because each one locks
-- a table that every message writes: with two of them in one transaction, it
-- and a message being saved could wait for each other.
--
-- Only additions: the version before this one reads the types it knows, and
-- what it writes to `device_event` is told here too. It does not delete the
-- events of old messages, though. To go back to it for long:
--   DROP TRIGGER "message_account_event" ON "device_event";
--   DROP TRIGGER "group_account_event" ON "chat";

-- A device's log has each fact of a message once, on every channel, whoever
-- wrote it (the connector or the API), and none of an import. So it is read
-- here, in the transaction that saved the message, and no writer changes. No
-- text, name, phone or emoji is copied.
CREATE FUNCTION public.message_account_event() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  p jsonb := NEW.payload;
  told text := CASE NEW.type
    WHEN 'message.received' THEN 'chat.message_received'
    WHEN 'message.sent' THEN 'chat.message_sent'
    WHEN 'message.reaction' THEN 'chat.message_reacted'
    WHEN 'message.status' THEN CASE p->>'status'
      WHEN 'DELIVERY_ACK' THEN 'chat.message_delivered'
      WHEN 'READ' THEN 'chat.message_read'
      WHEN 'FAILED' THEN 'chat.message_failed' END
    WHEN 'message.updated' THEN CASE p->>'change'
      WHEN 'edited' THEN 'chat.message_edited'
      WHEN 'deleted' THEN 'chat.message_deleted' END
  END;
  is_reaction boolean := NEW.type = 'message.reaction';
  -- The channel says these three; whoever sent the message did not do them.
  is_receipt boolean := NEW.type = 'message.status';
  m record;
  c record;
  is_ours boolean;
  -- The row of `message` that says who did it.
  done_by text;
  who record;
  author text := 'contact';
BEGIN
  IF told IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id, chat_id, type, content_type, occurred_at INTO m
  FROM message
  WHERE id = CASE WHEN is_receipt THEN p->>'outboxId' ELSE p->>'messageId' END;
  -- A reaction may be to a message that is not stored. What only carries a
  -- reaction or a delete is no message.
  IF NOT is_reaction AND (m.id IS NULL OR m.content_type IN ('reaction', 'revoke')) THEN
    RETURN NULL;
  END IF;

  SELECT h.id, h.account_id, h.device_id, h.type, h.is_group, h.contact_id,
         h.assignee_user_id, h.assignee_agent_id INTO c
  FROM chat h JOIN device d ON d.id = h.device_id
  WHERE h.id = COALESCE(m.chat_id, p->>'chatId') AND h.device_id = NEW.device_id
    AND h.deleted_at IS NULL
    -- The notifier of the AI actions talks to who approves: no conversation of
    -- the account.
    AND NOT d.is_notifier;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  is_ours := CASE WHEN is_reaction THEN (p->>'fromMe')::boolean ELSE m.type = 'OUTBOUND' END;
  IF is_ours THEN
    done_by := CASE
      -- Ours is the newest that counts (`shownReaction`, in both writers).
      WHEN is_reaction THEN (
        SELECT r.id FROM message r
        WHERE r.chat_id = c.id AND r.content_type = 'reaction'
          AND r.target_wa_message_id = p->>'targetWaMessageId' AND r.type = 'OUTBOUND'
          AND (r.status IS NULL OR r.status NOT IN ('PENDING', 'SENDING', 'FAILED', 'UNCERTAIN'))
        ORDER BY r.occurred_at DESC, r.created_at DESC, r.id DESC
        LIMIT 1)
      -- The send that changed it; none when it was done on the phone.
      WHEN NEW.type = 'message.updated' THEN p->>'outboxId'
      ELSE m.id
    END;
  END IF;
  SELECT source::text AS source, sent_by_user_id, sent_by_agent_id INTO who
  FROM message WHERE id = done_by;
  IF is_ours THEN
    author := CASE
      WHEN who.sent_by_agent_id IS NOT NULL THEN 'agent'
      WHEN who.sent_by_user_id IS NOT NULL OR who.source = 'dashboard' THEN 'user'
      WHEN who.source IN ('api', 'mcp') THEN 'api'
      ELSE 'device'
    END;
  END IF;

  INSERT INTO account_event (id, account_id, type, contact_id, chat_id,
    actor_user_id, actor_agent_id, source, assignee_user_id, assignee_agent_id,
    payload, occurred_at)
  VALUES (gen_random_uuid()::text, c.account_id, told, c.contact_id, c.id,
    CASE WHEN author = 'user' AND NOT is_receipt THEN who.sent_by_user_id END,
    CASE WHEN author = 'agent' AND NOT is_receipt THEN who.sent_by_agent_id END,
    CASE WHEN who.source IN ('dashboard', 'mcp', 'api') AND NOT is_receipt THEN who.source ELSE 'system' END,
    c.assignee_user_id, c.assignee_agent_id,
    jsonb_build_object(
      'chatId', c.id, 'channel', c.type::text, 'deviceId', c.device_id,
      'messageId', m.id, 'messageType', COALESCE(p->>'messageType', m.content_type::text),
      'isGroup', c.is_group, 'by', author)
    || CASE told
         WHEN 'chat.message_failed' THEN jsonb_build_object('reason', p->>'reason')
         WHEN 'chat.message_reacted' THEN jsonb_build_object('removed', COALESCE(p->>'emoji', '') = '')
         ELSE '{}'::jsonb
       END,
    CASE WHEN NEW.type IN ('message.received', 'message.sent') THEN m.occurred_at ELSE NEW.created_at END);
  RETURN NULL;
END $$;

CREATE TRIGGER "message_account_event" AFTER INSERT ON "device_event"
  FOR EACH ROW WHEN (NEW.type LIKE 'message.%')
  EXECUTE FUNCTION public.message_account_event();

-- As in `20270202000001_account_event`, plus the device of the chat.
CREATE OR REPLACE FUNCTION public.message_chat_started() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  c record;
BEGIN
  SELECT contact_id, is_group, type, assignee_user_id, assignee_agent_id INTO c
  FROM chat WHERE id = NEW.chat_id;
  IF c.contact_id IS NULL OR c.is_group THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM message WHERE chat_id = NEW.chat_id AND id <> NEW.id) THEN
    RETURN NULL;
  END IF;
  -- The notifier of the AI actions talks to who approves: no conversation of
  -- the account.
  IF EXISTS (SELECT 1 FROM device WHERE id = NEW.device_id AND is_notifier) THEN
    RETURN NULL;
  END IF;
  INSERT INTO account_event (id, account_id, type, deal_id, pipeline_id, contact_id, chat_id,
    actor_user_id, actor_agent_id, source, batch_id, assignee_user_id, assignee_agent_id,
    payload, occurred_at)
  SELECT gen_random_uuid()::text, NEW.account_id, 'chat.started', d.id, d.pipeline_id,
         c.contact_id, NEW.chat_id,
         CASE WHEN NEW.sent_by_agent_id IS NULL THEN NEW.sent_by_user_id END,
         NEW.sent_by_agent_id,
         CASE WHEN NEW.source::text IN ('dashboard', 'mcp', 'api') THEN NEW.source::text ELSE 'system' END,
         NEW.id,
         CASE WHEN d.id IS NULL THEN c.assignee_user_id ELSE d.assignee_user_id END,
         CASE WHEN d.id IS NULL THEN c.assignee_agent_id ELSE d.assignee_agent_id END,
         jsonb_build_object(
           'by', CASE WHEN NEW.type = 'INBOUND' THEN 'contact'
                      WHEN NEW.sent_by_agent_id IS NOT NULL THEN 'agent'
                      WHEN NEW.sent_by_user_id IS NOT NULL THEN 'user'
                      ELSE 'device' END,
           'channel', c.type::text,
           'chatId', NEW.chat_id,
           'deviceId', NEW.device_id,
           'isGroup', false),
         NEW.occurred_at
    FROM (SELECT 1) AS one
    LEFT JOIN deal d
      ON d.contact_id = c.contact_id AND d.account_id = NEW.account_id AND d.status = 'OPEN';
  RETURN NULL;
END $$;
