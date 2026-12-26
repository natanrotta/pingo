-- The log of the whole account: what happens to a contact, a deal, the
-- assignee of a chat or an agent's request, one row each, written in the
-- transaction of the change. It takes the place of the history of the deals.
--
-- Only additions: `crm_event` stays for the version before this one, which
-- writes and reads it until it is replaced and again after a rollback. What
-- it writes is copied here, by the same rules as the rows it already had. A
-- later migration drops it, with `crm_event_type`, `account_event_of_crm` and
-- the trigger.
--
-- Rollback: run the previous version again. Its history has no line of what
-- happened meanwhile, nor of a conversation that starts while it runs (the
-- function below writes only here); the next deploy has it all.

CREATE TABLE "account_event" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "deal_id" TEXT,
    "pipeline_id" TEXT,
    "contact_id" TEXT,
    "chat_id" TEXT,
    "campaign_id" TEXT,
    "actor_user_id" TEXT,
    "actor_agent_id" TEXT,
    "source" TEXT NOT NULL,
    "ai_action_id" TEXT,
    "batch_id" TEXT,
    "assignee_user_id" TEXT,
    "assignee_agent_id" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "account_event_actor_chk"
      CHECK (num_nonnulls("actor_user_id", "actor_agent_id") <= 1),
    CONSTRAINT "account_event_assignee_chk"
      CHECK (num_nonnulls("assignee_user_id", "assignee_agent_id") <= 1),
    CONSTRAINT "account_event_source_chk"
      CHECK ("source" IN ('dashboard', 'mcp', 'api', 'whatsapp', 'import', 'webhook', 'system'))
);
ALTER TABLE "account_event" ADD CONSTRAINT "account_event_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A line of the old history as a row of the log. Who took a deal for itself
-- was a type (ASSIGNED); it is read here from the author, which the same rule
-- wrote.
-- Its columns are named, here and in both inserts, so a column added to the
-- log later does not break the version that still writes `crm_event`.
CREATE FUNCTION public.account_event_of_crm(e crm_event) RETURNS TABLE (
    id text, account_id text, type text, deal_id text, pipeline_id text,
    contact_id text, chat_id text, campaign_id text, actor_user_id text,
    actor_agent_id text, source text, ai_action_id text, batch_id text,
    assignee_user_id text, assignee_agent_id text, payload jsonb,
    occurred_at timestamp, created_at timestamp)
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT e.id, e.account_id,
    CASE e.type
      WHEN 'DEAL_CREATED' THEN 'deal.created'
      WHEN 'ASSIGNED' THEN 'deal.assigned'
      WHEN 'PASSED_ON' THEN 'deal.assigned'
      WHEN 'CHAT_STARTED' THEN 'chat.started'
      WHEN 'STAGE_MOVED' THEN 'deal.stage_moved'
      WHEN 'WON' THEN 'deal.won'
      WHEN 'LOST' THEN 'deal.lost'
      WHEN 'REOPENED' THEN 'deal.reopened'
      WHEN 'ACTION_REQUIRED' THEN
        CASE WHEN e.payload->>'mode' = 'handoff' THEN 'handoff.opened' ELSE 'action.requested' END
      WHEN 'ACTION_RESOLVED' THEN
        CASE WHEN e.payload->>'outcome' = 'assumed' THEN 'handoff.assumed' ELSE 'action.decided' END
      WHEN 'ACTION_FAILED' THEN 'action.failed'
      WHEN 'REMOVED' THEN 'deal.removed'
    END,
    e.deal_id,
    COALESCE((SELECT d.pipeline_id FROM deal d WHERE d.id = e.deal_id),
      CASE WHEN e.type = 'DEAL_CREATED' THEN e.payload->>'pipelineId' END),
    e.contact_id,
    CASE WHEN e.type = 'CHAT_STARTED' THEN COALESCE(e.payload->>'chat_id', e.payload->>'chatId') END,
    NULL::text, e.actor_user_id, e.actor_agent_id, e.source, e.ai_action_id,
    -- The lines of one start, a deal each, are of one batch, as the new ones.
    CASE WHEN e.type = 'CHAT_STARTED' THEN
      COALESCE(e.payload->>'chat_id', e.payload->>'chatId') || '@' || e.occurred_at END,
    NULL::text, NULL::text,
    CASE
      WHEN e.type IN ('ASSIGNED', 'PASSED_ON') THEN e.payload || jsonb_build_object('taken',
        COALESCE(e.payload->'to'->>'id' IN (e.actor_user_id, e.actor_agent_id), false))
      WHEN e.type = 'CHAT_STARTED' AND e.payload ? 'chat_id' THEN
        (e.payload - 'chat_id') || jsonb_build_object('chatId', e.payload->>'chat_id')
      WHEN e.type = 'ACTION_REQUIRED' AND e.payload->>'mode' = 'handoff' THEN e.payload - 'mode' - 'kind'
      WHEN e.type = 'ACTION_REQUIRED' THEN e.payload - 'mode'
      WHEN e.type = 'ACTION_RESOLVED' AND e.payload->>'outcome' = 'assumed' THEN e.payload - 'outcome' - 'kind'
      WHEN e.type = 'ACTION_FAILED' THEN e.payload - 'error'
      ELSE e.payload
    END,
    e.occurred_at, e.created_at
$$;

CREATE FUNCTION public.crm_event_to_account_event() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO account_event (id, account_id, type, deal_id, pipeline_id, contact_id, chat_id,
    campaign_id, actor_user_id, actor_agent_id, source, ai_action_id, batch_id,
    assignee_user_id, assignee_agent_id, payload, occurred_at, created_at)
  SELECT r.* FROM account_event_of_crm(NEW) AS r;
  RETURN NULL;
END $$;

-- First, so no line is written between the copy and the trigger: it holds the
-- writers of `crm_event` until the commit.
CREATE TRIGGER "crm_event_to_account_event" AFTER INSERT ON "crm_event"
  FOR EACH ROW EXECUTE FUNCTION public.crm_event_to_account_event();
INSERT INTO "account_event" (id, account_id, type, deal_id, pipeline_id, contact_id, chat_id,
    campaign_id, actor_user_id, actor_agent_id, source, ai_action_id, batch_id,
    assignee_user_id, assignee_agent_id, payload, occurred_at, created_at)
  SELECT r.* FROM "crm_event" e CROSS JOIN LATERAL public.account_event_of_crm(e) AS r;

-- The history of a deal, and that of a contact, its deals and chats included.
CREATE INDEX "account_event_account_id_deal_id_occurred_at_id_idx"
  ON "account_event"("account_id", "deal_id", "occurred_at" DESC, "id");
CREATE INDEX "account_event_account_id_contact_id_occurred_at_id_idx"
  ON "account_event"("account_id", "contact_id", "occurred_at" DESC, "id");
-- The pipeline report: the stage moves of an account in a period.
CREATE INDEX "account_event_stage_moved_idx"
  ON "account_event"("account_id", "occurred_at")
  WHERE "type" = 'deal.stage_moved';

-- "The conversation started", on each open deal of the contact, or on the
-- contact alone when it has none. The rows of one start share their batch.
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
           'chatId', NEW.chat_id),
         NEW.occurred_at
    FROM (SELECT 1) AS one
    LEFT JOIN deal d
      ON d.contact_id = c.contact_id AND d.account_id = NEW.account_id AND d.status = 'OPEN';
  RETURN NULL;
END $$;

-- As in the baseline, plus the event of the contact it creates or, on one
-- that was there, of the name or the phone the channel gave it.
CREATE OR REPLACE FUNCTION public.resolve_chat_contact(p_chat_id text, p_lid text, p_phone text, p_bsuid text, p_igsid text, p_username text, p_display_name text, p_previous_bsuid text DEFAULT NULL::text) RETURNS TABLE(linked_contact_id text, linked_chat_id text)
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  chat_row record;
  ch messaging_channel;
  strong_type messaging_identifier_type;
  strong_scope text := '';
  strong_value text;
  weak_type messaging_identifier_type;
  weak_value text;
  digits text := NULLIF(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), '');
  calling_code text;
  display text := NULLIF(btrim(left(btrim(regexp_replace(
    COALESCE(p_display_name, ''), '[[:cntrl:]]', '', 'g')), 120)), '');
  stand_in text;
  strong_contact text;
  weak_contact text;
  previous_contact text;
  candidates text[];
  survivor text;
  other text;
  phone_row record;
  handed record;
  moved text[];
  is_new boolean := false;
  changed text[] := '{}';
BEGIN
  -- Read unlocked: the identity keys come before any row lock.
  SELECT id, account_id, device_id, type, is_group, deleted_at INTO chat_row
  FROM chat WHERE id = p_chat_id;
  IF NOT FOUND OR chat_row.is_group OR chat_row.deleted_at IS NOT NULL THEN
    RETURN;
  END IF;

  CASE chat_row.type
    WHEN 'WHATSAPP' THEN
      ch := 'WHATSAPP_WEB'; strong_type := 'LID'; weak_type := 'PHONE';
      strong_value := NULLIF(btrim(p_lid), ''); weak_value := digits;
    WHEN 'WHATSAPP_OFFICIAL' THEN
      ch := 'WHATSAPP_CLOUD'; strong_type := 'BSUID'; weak_type := 'PHONE';
      strong_value := NULLIF(btrim(p_bsuid), ''); weak_value := digits;
      strong_scope := NULL;
      SELECT official_account_id INTO strong_scope
      FROM device_whatsapp_official WHERE device_id = chat_row.device_id;
      IF strong_scope IS NULL THEN
        RETURN QUERY SELECT NULL::text, p_chat_id;
        RETURN;
      END IF;
    WHEN 'INSTAGRAM' THEN
      ch := 'INSTAGRAM'; strong_type := 'IGSID'; weak_type := 'IG_USERNAME';
      strong_value := NULLIF(btrim(p_igsid), '');
      weak_value := NULLIF(lower(btrim(p_username)), '');
      strong_scope := chat_row.device_id;
    ELSE
      RETURN QUERY SELECT NULL::text, p_chat_id;
      RETURN;
  END CASE;
  IF strong_value IS NULL AND weak_value IS NULL THEN
    RETURN QUERY SELECT NULL::text, p_chat_id;
    RETURN;
  END IF;
  IF weak_type = 'PHONE' THEN
    calling_code := contact_phone_code(digits);
  END IF;

  PERFORM lock_person_keys(chat_row.account_id, ch, strong_type, strong_scope, strong_value,
    p_previous_bsuid, weak_type, weak_value, digits);

  -- Now the chat, as it is under the keys: merged away or deleted meanwhile,
  -- nothing for it.
  SELECT id, account_id, device_id, type, is_group, deleted_at INTO chat_row
  FROM chat WHERE id = p_chat_id FOR UPDATE;
  IF NOT FOUND OR chat_row.is_group OR chat_row.deleted_at IS NOT NULL THEN
    RETURN;
  END IF;

  IF p_previous_bsuid IS NOT NULL AND strong_type = 'BSUID' AND strong_value IS NOT NULL THEN
    UPDATE messaging_identity SET external_id = strong_value, updated_at = now()
    WHERE account_id = chat_row.account_id AND channel = ch AND identifier_type = 'BSUID'
      AND scope = strong_scope AND external_id = p_previous_bsuid
      AND NOT EXISTS (
        SELECT 1 FROM messaging_identity
        WHERE account_id = chat_row.account_id AND channel = ch AND identifier_type = 'BSUID'
          AND scope = strong_scope AND external_id = strong_value);
    SELECT i.contact_id INTO previous_contact FROM messaging_identity i
    JOIN contact c ON c.id = i.contact_id AND c.deleted_at IS NULL
    WHERE i.account_id = chat_row.account_id AND i.channel = ch AND i.identifier_type = 'BSUID'
      AND i.scope = strong_scope AND i.external_id = p_previous_bsuid;
  END IF;

  SELECT l.strong_contact, l.weak_contact INTO strong_contact, weak_contact
  FROM person_live_contacts(chat_row.account_id, ch, strong_type, strong_scope, strong_value,
    weak_type, weak_value, digits) AS l;

  candidates := ARRAY(
    SELECT id FROM contact
    WHERE id IN (strong_contact, weak_contact, previous_contact) AND deleted_at IS NULL
    ORDER BY id FOR UPDATE);
  SELECT id INTO survivor FROM contact WHERE id = ANY(candidates) ORDER BY created_at, id LIMIT 1;

  stand_in := CASE
    WHEN weak_type = 'PHONE' AND digits IS NOT NULL THEN '+' || digits
    WHEN weak_value IS NOT NULL THEN '@' || weak_value
    END;
  IF survivor IS NULL THEN
    INSERT INTO contact (account_id, name, name_source, source)
    VALUES (chat_row.account_id, COALESCE(display, stand_in, ''), 'CHANNEL', 'CHANNEL')
    RETURNING id INTO survivor;
    is_new := true;
    INSERT INTO account_event (id, account_id, type, contact_id, chat_id, source, payload, occurred_at)
    VALUES (gen_random_uuid()::text, chat_row.account_id, 'contact.created', survivor, p_chat_id,
      'system', jsonb_build_object('source', 'CHANNEL'), clock_timestamp());
  ELSE
    FOREACH other IN ARRAY candidates LOOP
      IF other <> survivor THEN
        PERFORM merge_contacts(other, survivor, p_chat_id);
      END IF;
    END LOOP;
    UPDATE contact c SET
      name = COALESCE(display, NULLIF(c.name, ''), stand_in, ''),
      updated_at = now()
    WHERE c.id = survivor AND c.name_source = 'CHANNEL'
      AND c.name IS DISTINCT FROM COALESCE(display, NULLIF(c.name, ''), stand_in, '');
    IF FOUND THEN
      changed := changed || 'name'::text;
    END IF;
  END IF;

  -- A deleted contact that still holds the person gives its identities of
  -- the channel to this one: the only way a deleted person's identifiers come
  -- back into use. All of them, so the person's other key (the LID of a phone
  -- start) reaches this contact too.
  FOR handed IN
    SELECT d.contact_id FROM person_deleted_contacts(chat_row.account_id, ch, strong_type,
      strong_scope, strong_value, weak_type, weak_value, digits) AS d
    ORDER BY d.contact_id
  LOOP
    WITH m AS (
      UPDATE messaging_identity SET contact_id = survivor, updated_at = now()
      WHERE contact_id = handed.contact_id AND channel = ch
      RETURNING id)
    SELECT COALESCE(array_agg(id ORDER BY id), '{}') INTO moved FROM m;
    INSERT INTO contact_merge (account_id, kind, from_contact_id, into_contact_id,
      identity_ids, chat_ids, merged_chat_ids, trigger_chat_id, channel)
    VALUES (chat_row.account_id, 'HANDOVER', handed.contact_id, survivor, moved,
      '{}', '{}', p_chat_id, ch);
  END LOOP;

  -- What the channel says now is the newest of its type on the contact
  -- (`updated_at`, read as the send address: `chat-person.ts`): written with
  -- the clock, after what a merge moved in this transaction, and touched only
  -- when another identity of its type is newer.
  INSERT INTO messaging_identity (account_id, contact_id, channel, identifier_type, scope, external_id,
    display_name, updated_at)
  SELECT chat_row.account_id, survivor, ch, t, s, v, display, clock_timestamp()
  FROM (VALUES (strong_type, strong_scope, strong_value), (weak_type, '', weak_value)) AS i(t, s, v)
  WHERE v IS NOT NULL
  ON CONFLICT (account_id, channel, identifier_type, scope, external_id) DO UPDATE SET
    contact_id = EXCLUDED.contact_id,
    display_name = COALESCE(EXCLUDED.display_name, messaging_identity.display_name),
    updated_at = clock_timestamp()
  WHERE messaging_identity.contact_id <> EXCLUDED.contact_id
    OR messaging_identity.display_name IS DISTINCT FROM COALESCE(EXCLUDED.display_name, messaging_identity.display_name)
    OR EXISTS (
      SELECT 1 FROM messaging_identity o
      WHERE o.contact_id = EXCLUDED.contact_id AND o.channel = EXCLUDED.channel
        AND o.identifier_type = EXCLUDED.identifier_type AND o.id <> messaging_identity.id
        AND o.updated_at >= messaging_identity.updated_at);

  -- The contact's phone, when it has none and no live contact holds that
  -- number; a deleted one gives it up.
  IF calling_code IS NOT NULL AND (SELECT phone_id FROM contact WHERE id = survivor) IS NULL THEN
    INSERT INTO phone (account_id, country_code, national_number, e164, owner_type)
    VALUES (chat_row.account_id, calling_code, substr(digits, length(calling_code) + 1), '+' || digits, 'CONTACT')
    ON CONFLICT (account_id, owner_type, e164) DO NOTHING;
    SELECT p.id, c.id AS holder, c.deleted_at IS NOT NULL AS holder_deleted INTO phone_row
    FROM phone p LEFT JOIN contact c ON c.phone_id = p.id
    WHERE p.account_id = chat_row.account_id AND p.owner_type = 'CONTACT' AND p.e164 = '+' || digits;
    IF phone_row.holder IS NOT NULL AND phone_row.holder_deleted THEN
      UPDATE contact SET phone_id = NULL, updated_at = now() WHERE id = phone_row.holder;
    END IF;
    IF phone_row.holder IS NULL OR phone_row.holder_deleted THEN
      UPDATE contact SET phone_id = phone_row.id, updated_at = now() WHERE id = survivor;
      changed := changed || 'phone'::text;
    END IF;
  END IF;
  IF NOT is_new AND cardinality(changed) > 0 THEN
    INSERT INTO account_event (id, account_id, type, contact_id, chat_id, source, payload, occurred_at)
    VALUES (gen_random_uuid()::text, chat_row.account_id, 'contact.updated', survivor, p_chat_id,
      'system', jsonb_build_object('fields', to_jsonb(changed)), clock_timestamp());
  END IF;

  -- One live chat per contact and device.
  linked_chat_id := p_chat_id;
  IF NOT EXISTS (SELECT 1 FROM chat WHERE id = p_chat_id) THEN
    SELECT id INTO linked_chat_id FROM chat
    WHERE contact_id = survivor AND device_id = chat_row.device_id AND deleted_at IS NULL;
  ELSIF (SELECT contact_id FROM chat WHERE id = p_chat_id) IS DISTINCT FROM survivor THEN
    SELECT id INTO other FROM chat
    WHERE contact_id = survivor AND device_id = chat_row.device_id AND id <> p_chat_id
      AND deleted_at IS NULL
    FOR UPDATE;
    IF other IS NOT NULL THEN
      linked_chat_id := kept_chat(p_chat_id, other, p_chat_id);
      IF linked_chat_id = p_chat_id THEN
        PERFORM merge_person_chats(other, p_chat_id);
      ELSE
        PERFORM merge_person_chats(p_chat_id, other);
      END IF;
    END IF;
    UPDATE chat SET contact_id = survivor WHERE id = linked_chat_id;
    -- A contact that had no chat (imported, or checked while it had none)
    -- gets its photo asked for now.
    UPDATE contact SET avatar_checked_at = NULL
    WHERE id = survivor AND avatar_key IS NULL AND avatar_checked_at IS NOT NULL;
  END IF;
  linked_contact_id := survivor;
  RETURN NEXT;
END;
$$;

-- As in the baseline, plus the event on the contact that stays.
CREATE OR REPLACE FUNCTION public.merge_contacts(p_from text, p_into text, p_trigger_chat text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  gone contact%ROWTYPE;
  kept contact%ROWTYPE;
  twin record;
  keep text;
  merged_chats text[] := '{}';
  moved_chats text[];
  moved_identities text[];
  email_kept text;
BEGIN
  SELECT * INTO gone FROM contact WHERE id = p_from;
  SELECT * INTO kept FROM contact WHERE id = p_into;
  IF gone.account_id IS DISTINCT FROM kept.account_id THEN
    RAISE EXCEPTION 'merge_contacts: the contacts are of two accounts';
  END IF;
  IF gone.deleted_at IS NOT NULL OR kept.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'merge_contacts: a deleted contact never merges';
  END IF;
  PERFORM 1 FROM chat WHERE contact_id IN (p_from, p_into) ORDER BY id FOR UPDATE;
  FOR twin IN
    SELECT f.id AS a, i.id AS b FROM chat f
    JOIN chat i ON i.device_id = f.device_id AND i.contact_id = p_into
      AND i.deleted_at IS NULL
    WHERE f.contact_id = p_from AND f.deleted_at IS NULL
  LOOP
    keep := kept_chat(twin.a, twin.b, p_trigger_chat);
    merged_chats := merged_chats || CASE WHEN keep = twin.a THEN twin.b ELSE twin.a END;
    PERFORM merge_person_chats(CASE WHEN keep = twin.a THEN twin.b ELSE twin.a END, keep);
  END LOOP;
  WITH moved AS (
    UPDATE chat SET contact_id = p_into WHERE contact_id = p_from RETURNING id)
  SELECT COALESCE(array_agg(id ORDER BY id), '{}') INTO moved_chats FROM moved;

  WITH moved AS (
    UPDATE messaging_identity SET contact_id = p_into, updated_at = now()
    WHERE contact_id = p_from RETURNING id)
  SELECT COALESCE(array_agg(id ORDER BY id), '{}') INTO moved_identities FROM moved;
  INSERT INTO contact_tag (account_id, contact_id, tag_id, created_at)
  SELECT account_id, p_into, tag_id, created_at FROM contact_tag WHERE contact_id = p_from
  ON CONFLICT (contact_id, tag_id) DO NOTHING;
  DELETE FROM contact_tag WHERE contact_id = p_from;

  UPDATE contact SET
    merged_into_id = p_into,
    deleted_at = now(),
    phone_id = NULL,
    avatar_key = NULL,
    avatar_checked_at = NULL,
    updated_at = now()
  WHERE id = p_from;
  SELECT e INTO email_kept
  FROM unnest(ARRAY[kept.email, gone.email]) WITH ORDINALITY AS u(e, n)
  WHERE e IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM contact o
    WHERE o.account_id = kept.account_id AND o.email = u.e AND o.deleted_at IS NULL
      AND o.id <> p_into)
  ORDER BY n
  LIMIT 1;
  UPDATE contact c SET
    name = CASE
      WHEN c.name_source = 'CHANNEL' AND (gone.name_source = 'USER' OR c.name = '') THEN gone.name
      ELSE c.name END,
    name_source = CASE WHEN gone.name_source = 'USER' THEN 'USER' ELSE c.name_source END,
    email = email_kept,
    phone_id = COALESCE(c.phone_id, gone.phone_id),
    avatar_checked_at = CASE WHEN c.avatar_key IS NULL THEN gone.avatar_checked_at ELSE c.avatar_checked_at END,
    avatar_key = COALESCE(c.avatar_key, gone.avatar_key),
    updated_at = now()
  WHERE c.id = p_into;
  DELETE FROM phone p
  WHERE p.id = gone.phone_id AND NOT EXISTS (SELECT 1 FROM contact WHERE phone_id = p.id);

  INSERT INTO contact_merge (account_id, from_contact_id, into_contact_id, identity_ids,
    chat_ids, merged_chat_ids, trigger_chat_id, channel, email_dropped)
  SELECT kept.account_id, p_from, p_into, moved_identities, moved_chats, merged_chats,
    p_trigger_chat, chat_channel(c.type),
    (kept.email IS NOT NULL AND kept.email IS DISTINCT FROM email_kept)
      OR (gone.email IS NOT NULL AND gone.email IS DISTINCT FROM email_kept)
  FROM (SELECT 1) AS one LEFT JOIN chat c ON c.id = p_trigger_chat;
  INSERT INTO account_event (id, account_id, type, contact_id, chat_id, source, payload, occurred_at)
  VALUES (gen_random_uuid()::text, kept.account_id, 'contact.merged', p_into, p_trigger_chat,
    'system', jsonb_build_object('fromContactId', p_from), clock_timestamp());
END;
$$;
