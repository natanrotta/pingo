-- A chat no longer says who the person is (contacts, Etapa 4c): the contact
-- and its `messaging_identity` do. The writers resolve the contact from the
-- identifiers a channel gave and find the person's chat through it
-- (`person_chat` for the official WhatsApp and Instagram, `link_whatsapp_chat`
-- for a WhatsApp chat, which is still found by its JID: the channel's address).
-- `phone`, `bsuid`, `igsid` and `username` go; `name` and the photo are a
-- group's only. Every writer of a person takes its identity keys before any
-- row (`lock_person_keys`). The databases start empty: plain DDL, in one
-- transaction.

BEGIN;

-- What reads the columns that go.
DROP TRIGGER "chat_live" ON "chat";
DROP INDEX "chat_search_idx";
DROP FUNCTION chat_search_text(text, text, text);
DROP INDEX "chat_official_phone_key";
DROP INDEX "chat_instagram_username_key";
DROP INDEX "chat_instagram_username_idx";
ALTER TABLE "chat" DROP CONSTRAINT "chat_identity_chk";
DROP FUNCTION link_chat_contact(text, text);

-- Their own indexes (`chat_device_id_bsuid_key`, `chat_device_id_igsid_key`,
-- `chat_device_id_phone_idx`) go with them.
ALTER TABLE "chat"
  DROP COLUMN "phone",
  DROP COLUMN "bsuid",
  DROP COLUMN "igsid",
  DROP COLUMN "username";

-- A WhatsApp chat has its JID (a deleted one may have given it up); an
-- official or Instagram one never has one, and is never a group.
ALTER TABLE "chat" ADD CONSTRAINT "chat_identity_chk" CHECK (
  CASE type
    WHEN 'WHATSAPP' THEN (jid IS NOT NULL OR deleted_at IS NOT NULL) AND close_window_at IS NULL
    ELSE jid IS NULL AND NOT is_group
  END);
-- A person's name and photo are the contact's.
ALTER TABLE "chat" ADD CONSTRAINT "chat_group_only_chk" CHECK (
  is_group OR (name IS NULL AND avatar_key IS NULL AND avatar_checked_at IS NULL));

-- Every person chat has its contact (a group has none: `chat_contact_chk`).
-- Checked at the commit: a writer creates the chat, then links it, in one
-- transaction. A CHECK cannot wait for the commit.
CREATE FUNCTION chat_person_contact() RETURNS trigger
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM chat WHERE id = NEW.id AND NOT is_group AND contact_id IS NULL) THEN
    RAISE EXCEPTION 'a person chat has no contact'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'chat_person_contact';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER "chat_person_contact"
  AFTER INSERT OR UPDATE OF contact_id, is_group ON "chat"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION chat_person_contact();

-- As before, without `username`: a person's name and username are told by
-- `contact_live` and `identity_live`.
CREATE TRIGGER "chat_live"
  AFTER UPDATE OF unread_count, name, avatar_key, deleted_at, contact_id ON "chat"
  FOR EACH ROW
  WHEN (NEW.unread_count < OLD.unread_count
    OR OLD.name IS DISTINCT FROM NEW.name
    OR OLD.avatar_key IS DISTINCT FROM NEW.avatar_key
    OR (OLD.deleted_at IS NULL) <> (NEW.deleted_at IS NULL)
    OR OLD.contact_id IS DISTINCT FROM NEW.contact_id)
  EXECUTE FUNCTION chat_live();

-- A phone or username a channel gave the person is shown with their chats of
-- that channel: the inbox hears it.
CREATE FUNCTION identity_live() RETURNS trigger
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
BEGIN
  PERFORM live_event(c.account_id, 'chat.updated', c.device_id, c.id, NULL)
  FROM chat c
  WHERE c.contact_id = NEW.contact_id AND c.deleted_at IS NULL
    AND chat_channel(c.type) = NEW.channel;
  RETURN NULL;
END $$;

CREATE TRIGGER "identity_live"
  AFTER INSERT OR UPDATE OF external_id ON "messaging_identity"
  FOR EACH ROW
  WHEN (NEW.identifier_type IN ('PHONE', 'IG_USERNAME'))
  EXECUTE FUNCTION identity_live();

-- Which of two chats of one person stays: the one with the LID (WhatsApp's
-- own key), else the one its writer is on, else the older.
CREATE OR REPLACE FUNCTION kept_chat(a text, b text, prefer text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path FROM CURRENT
AS $$
  SELECT id FROM chat WHERE id IN (a, b)
  ORDER BY COALESCE(jid LIKE '%@lid', false) DESC, (id = prefer) DESC, created_at, id
  LIMIT 1;
$$;

-- As 20261224110000_final_deletion, with the JID as the only key that moves.
CREATE OR REPLACE FUNCTION merge_person_chats(p_from text, p_into text)
RETURNS void
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
  gone chat%ROWTYPE;
BEGIN
  IF EXISTS (
    SELECT 1 FROM chat f, chat i
    WHERE f.id = p_from AND i.id = p_into
      AND (f.device_id <> i.device_id OR f.account_id <> i.account_id))
  THEN
    RAISE EXCEPTION 'merge_person_chats: the chats are of two devices';
  END IF;
  UPDATE message m SET chat_id = p_into, updated_at = now()
  WHERE m.chat_id = p_from AND NOT EXISTS (
    SELECT 1 FROM message o
    WHERE o.chat_id = p_into AND o.wa_message_id = m.wa_message_id);
  UPDATE message r SET reply_to_message_id = kept.id
  FROM message dropped
  JOIN message kept ON kept.chat_id = p_into AND kept.wa_message_id = dropped.wa_message_id
  WHERE dropped.chat_id = p_from AND r.chat_id = p_into AND r.reply_to_message_id = dropped.id;

  UPDATE chat c SET
    last_message_at = GREATEST(c.last_message_at, old.last_message_at),
    last_inbound_at = GREATEST(c.last_inbound_at, old.last_inbound_at),
    close_window_at = GREATEST(c.close_window_at, old.close_window_at),
    answered_at = GREATEST(c.answered_at, old.answered_at),
    has_post_messages = c.has_post_messages OR old.has_post_messages,
    waiting_since = (
      SELECT w.occurred_at FROM message w
      WHERE w.chat_id = c.id
        AND w.occurred_at > COALESCE(GREATEST(c.answered_at, old.answered_at), '-infinity')
        AND w.type = 'INBOUND'
        AND w.content_type NOT IN ('reaction', 'system')
        AND COALESCE(w.wa_message_id, '') NOT LIKE 'comment:%'
        AND COALESCE(w.wa_message_id, '') NOT LIKE 'mention:%'
      ORDER BY w.occurred_at, w.id
      LIMIT 1),
    announced_at = GREATEST(c.announced_at, old.announced_at),
    reserved_until = GREATEST(c.reserved_until, old.reserved_until),
    dismissed_at = GREATEST(c.dismissed_at, old.dismissed_at),
    updated_at = now()
  FROM chat old
  WHERE c.id = p_into AND old.id = p_from;

  DELETE FROM chat WHERE id = p_from RETURNING * INTO gone;
  -- Only now is it free: two chats cannot have one JID.
  UPDATE chat SET jid = gone.jid
  WHERE id = p_into AND gone.jid LIKE '%@lid' AND COALESCE(jid NOT LIKE '%@lid', true);
END;
$$;

-- The identity keys of a person, taken in one order (sorted) by every writer
-- that links or merges one, before it locks any chat or contact row: two
-- writers of one person (a WhatsApp message and an official one share the
-- `contact-phone` key) wait for each other here instead of deadlocking on the
-- rows. Taking a key again is free.
CREATE FUNCTION lock_person_keys(
  p_account_id text,
  p_channel messaging_channel,
  p_strong_type messaging_identifier_type,
  p_strong_scope text,
  p_strong text,
  p_previous_bsuid text,
  p_weak_type messaging_identifier_type,
  p_weak text,
  p_digits text
)
RETURNS void
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
  lock_key text;
BEGIN
  FOR lock_key IN
    SELECT k FROM unnest(ARRAY[
      CASE WHEN p_strong IS NOT NULL THEN
        concat_ws(':', 'contact-identity', p_account_id, p_channel, p_strong_type, p_strong_scope, p_strong) END,
      CASE WHEN p_previous_bsuid IS NOT NULL AND p_strong_type = 'BSUID' THEN
        concat_ws(':', 'contact-identity', p_account_id, p_channel, p_strong_type, p_strong_scope, p_previous_bsuid) END,
      CASE WHEN p_weak IS NOT NULL THEN
        concat_ws(':', 'contact-identity', p_account_id, p_channel, p_weak_type, '', p_weak) END,
      CASE WHEN p_weak_type = 'PHONE' AND contact_phone_code(p_digits) IS NOT NULL THEN
        concat_ws(':', 'contact-phone', p_account_id, p_digits) END
    ]) AS k
    WHERE k IS NOT NULL
    ORDER BY k
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(lock_key, 0));
  END LOOP;
END;
$$;

-- As 20261224110000_final_deletion, with the keys first: the chat is read,
-- the keys taken (`lock_person_keys`), and only then is the chat locked and
-- read again. The channel's identifiers are the newest of their type on the
-- contact (`updated_at`), so a phone said again is where a send goes.
CREATE OR REPLACE FUNCTION resolve_chat_contact(
  p_chat_id text,
  p_lid text,
  p_phone text,
  p_bsuid text,
  p_igsid text,
  p_username text,
  p_display_name text,
  p_previous_bsuid text DEFAULT NULL
)
RETURNS TABLE (linked_contact_id text, linked_chat_id text)
LANGUAGE plpgsql
SET search_path FROM CURRENT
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
    END IF;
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

-- The keys `link_whatsapp_chat` will take for this JID and phone, for a
-- WhatsApp writer to take before it writes the chat row (the connector's
-- `upsertChat`, `openWhatsAppChat`): the row it writes is locked from then on.
-- Nothing for a group, or a JID of no person.
CREATE FUNCTION lock_whatsapp_person(p_device_id text, p_jid text, p_phone text)
RETURNS void
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
  account text;
  lid text := CASE WHEN p_jid LIKE '%@lid' THEN NULLIF(btrim(split_part(p_jid, '@', 1)), '') END;
  digits text := NULLIF(regexp_replace(COALESCE(NULLIF(btrim(p_phone), ''),
    CASE WHEN p_jid LIKE '%@s.whatsapp.net' THEN split_part(p_jid, '@', 1) END, ''), '\D', '', 'g'), '');
BEGIN
  IF lid IS NULL AND digits IS NULL THEN
    RETURN;
  END IF;
  SELECT account_id INTO account FROM device WHERE id = p_device_id AND type = 'WHATSAPP';
  IF account IS NOT NULL THEN
    PERFORM lock_person_keys(account, 'WHATSAPP_WEB', 'LID', '', lid, NULL, 'PHONE', digits, digits);
  END IF;
END;
$$;

-- A WhatsApp person chat, found by its JID, gets its contact: the LID of its
-- JID, and the phone the connector or the API knows (else the one of a phone
-- JID). It replaces `link_chat_contact`, which read them from the chat. Only
-- for the chat's own writers (the connector, `openWhatsAppChat`), which found
-- or wrote it in their device: it trusts the chat id it is given.
CREATE FUNCTION link_whatsapp_chat(p_chat_id text, p_phone text, p_display_name text)
RETURNS TABLE (linked_contact_id text, linked_chat_id text)
LANGUAGE sql
SET search_path FROM CURRENT
AS $$
  SELECT r.linked_contact_id, r.linked_chat_id
  FROM chat c,
    LATERAL resolve_chat_contact(
      c.id,
      CASE WHEN c.jid LIKE '%@lid' THEN split_part(c.jid, '@', 1) END,
      COALESCE(NULLIF(btrim(p_phone), ''),
        CASE WHEN c.jid LIKE '%@s.whatsapp.net' THEN split_part(c.jid, '@', 1) END),
      NULL, NULL, NULL,
      p_display_name,
      NULL) AS r
  WHERE c.id = p_chat_id AND c.type = 'WHATSAPP' AND NOT c.is_group;
$$;

-- The live chat of the person an official or Instagram channel names, locked,
-- with its contact: the chat of the contact of the strong identifier (BSUID,
-- IGSID), else of the previous BSUID, else the chat a send already knew, else
-- the chat of the weak one's contact (phone, username). None: a new chat.
-- Then `resolve_chat_contact` runs on it (merging what the identifiers join;
-- the chat found stays). Taken under the identity locks of
-- `resolve_chat_contact` (the same keys), so two first messages of one
-- person make one chat.
--
-- `p_inbound`: what the person sends. It was checked (`inbound_dropped`)
-- before; a delete that committed since is a refusal (PD001, as the trigger
-- `message_live_chat`), never a new chat. Nothing for a device that is not of
-- these channels, or an official one with no official account.
CREATE FUNCTION person_chat(
  p_device_id text,
  p_phone text,
  p_bsuid text,
  p_igsid text,
  p_username text,
  p_display_name text,
  p_previous_bsuid text DEFAULT NULL,
  p_known_chat text DEFAULT NULL,
  p_inbound boolean DEFAULT false
)
RETURNS TABLE (linked_contact_id text, linked_chat_id text)
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
  dev record;
  ch messaging_channel;
  strong_type messaging_identifier_type;
  strong_scope text := '';
  strong_value text;
  weak_type messaging_identifier_type;
  weak_value text;
  digits text := NULLIF(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), '');
  live record;
  previous_contact text;
  person_chat_id text;
BEGIN
  SELECT d.id, d.account_id, d.type, o.official_account_id INTO dev
  FROM device d LEFT JOIN device_whatsapp_official o ON o.device_id = d.id
  WHERE d.id = p_device_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  CASE dev.type
    WHEN 'WHATSAPP_OFFICIAL' THEN
      IF dev.official_account_id IS NULL THEN
        RETURN;
      END IF;
      ch := 'WHATSAPP_CLOUD'; strong_type := 'BSUID'; weak_type := 'PHONE';
      strong_value := NULLIF(btrim(p_bsuid), ''); weak_value := digits;
      strong_scope := dev.official_account_id;
    WHEN 'INSTAGRAM' THEN
      ch := 'INSTAGRAM'; strong_type := 'IGSID'; weak_type := 'IG_USERNAME';
      strong_value := NULLIF(btrim(p_igsid), '');
      weak_value := NULLIF(lower(btrim(p_username)), '');
      strong_scope := p_device_id;
    ELSE
      RETURN;
  END CASE;
  IF strong_value IS NULL AND weak_value IS NULL THEN
    RETURN;
  END IF;

  -- The keys of `resolve_chat_contact` (it takes them again), before any row.
  PERFORM lock_person_keys(dev.account_id, ch, strong_type, strong_scope, strong_value,
    p_previous_bsuid, weak_type, weak_value, digits);

  IF p_inbound AND inbound_dropped(p_device_id, NULL, NULL, p_phone, p_bsuid, p_igsid, p_username) THEN
    RAISE EXCEPTION 'message for a deleted chat' USING ERRCODE = 'PD001';
  END IF;

  FOR attempt IN 1..3 LOOP
    SELECT l.strong_contact, l.weak_contact INTO live
    FROM person_live_contacts(dev.account_id, ch, strong_type, strong_scope, strong_value,
      weak_type, weak_value, digits) AS l;
    previous_contact := NULL;
    IF p_previous_bsuid IS NOT NULL AND strong_type = 'BSUID' THEN
      SELECT i.contact_id INTO previous_contact FROM messaging_identity i
      JOIN contact c ON c.id = i.contact_id AND c.deleted_at IS NULL
      WHERE i.account_id = dev.account_id AND i.channel = ch AND i.identifier_type = 'BSUID'
        AND i.scope = strong_scope AND i.external_id = p_previous_bsuid;
    END IF;
    person_chat_id := NULL;
    SELECT c.id INTO person_chat_id FROM chat c
    WHERE c.device_id = p_device_id AND c.deleted_at IS NULL
      AND (c.contact_id IN (live.strong_contact, previous_contact, live.weak_contact)
        OR c.id = p_known_chat)
    ORDER BY CASE
        WHEN c.contact_id = live.strong_contact THEN 0
        WHEN c.contact_id = previous_contact THEN 1
        WHEN c.id = p_known_chat THEN 2
        ELSE 3 END,
      c.id
    LIMIT 1;
    IF person_chat_id IS NULL THEN
      INSERT INTO chat (account_id, device_id, type)
      VALUES (dev.account_id, p_device_id, dev.type)
      RETURNING id INTO person_chat_id;
    END IF;
    RETURN QUERY
      SELECT r.linked_contact_id, r.linked_chat_id
      FROM resolve_chat_contact(person_chat_id, NULL, p_phone, p_bsuid, p_igsid, p_username,
        p_display_name, p_previous_bsuid) AS r;
    IF FOUND THEN
      RETURN;
    END IF;
    -- Merged away or deleted while this waited for it.
    IF p_inbound AND EXISTS (SELECT 1 FROM chat WHERE id = person_chat_id AND deleted_at IS NOT NULL) THEN
      RAISE EXCEPTION 'message for a deleted chat' USING ERRCODE = 'PD001';
    END IF;
  END LOOP;
  -- Bad timing: the writer tries the transaction again (40001).
  RAISE EXCEPTION 'person_chat: the chat kept moving' USING ERRCODE = '40001';
END;
$$;

-- As 20261224110000_final_deletion: only a JID is unique on a chat now, so a
-- start frees the JIDs of the person's deleted WhatsApp chats (its own, its
-- phone JID, or any whose contact holds these identifiers or the phone).
CREATE OR REPLACE FUNCTION release_deleted_chats(
  p_device_id text,
  p_jid text,
  p_phone text,
  p_bsuid text,
  p_igsid text,
  p_username text
)
RETURNS void
LANGUAGE sql
SET search_path FROM CURRENT
AS $$
  WITH k AS (
    SELECT d.id AS device_id, d.account_id, chat_channel(d.type) AS channel,
      NULLIF(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), '') AS digits,
      CASE WHEN p_jid LIKE '%@lid' THEN split_part(p_jid, '@', 1) END AS lid,
      NULLIF(lower(btrim(p_username)), '') AS username
    FROM device d WHERE d.id = p_device_id AND d.type = 'WHATSAPP'
  ), holders AS (
    SELECT i.contact_id FROM messaging_identity i, k
    WHERE i.account_id = k.account_id AND i.channel = k.channel
      AND ((i.identifier_type = 'LID' AND i.external_id = k.lid)
        OR (i.identifier_type = 'PHONE' AND i.external_id = k.digits))
    UNION
    SELECT c.id FROM phone p JOIN contact c ON c.phone_id = p.id, k
    WHERE p.account_id = k.account_id AND p.owner_type = 'CONTACT'
      AND p.e164 = '+' || k.digits
  ), gone AS (
    SELECT c.id FROM chat c, k
    WHERE c.device_id = k.device_id AND c.deleted_at IS NOT NULL AND c.jid IS NOT NULL
      AND (c.jid IN (p_jid, k.digits || '@s.whatsapp.net')
        OR c.contact_id IN (SELECT contact_id FROM holders))
    ORDER BY c.id
    FOR UPDATE OF c)
  UPDATE chat SET jid = NULL, updated_at = now()
  FROM gone WHERE chat.id = gone.id;
$$;

-- As 20261224110000_final_deletion. A chat is looked up by its keys only on
-- WhatsApp (the JID, else the phone JID); an official or Instagram person is
-- found through the contacts the identifiers name, as before when no chat had
-- the keys.
CREATE OR REPLACE FUNCTION inbound_dropped(
  p_device_id text,
  p_jid text,
  p_lid text,
  p_phone text,
  p_bsuid text,
  p_igsid text,
  p_username text
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
  dev record;
  ch messaging_channel;
  digits text := NULLIF(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), '');
  found_chat record;
  strong_type messaging_identifier_type;
  strong_scope text := '';
  strong_value text;
  weak_type messaging_identifier_type;
  weak_value text;
  live_contact text;
  has_chat boolean := false;
BEGIN
  SELECT d.id, d.account_id, d.type, o.official_account_id INTO dev
  FROM device d LEFT JOIN device_whatsapp_official o ON o.device_id = d.id
  WHERE d.id = p_device_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  ch := chat_channel(dev.type);

  IF dev.type = 'WHATSAPP' THEN
    SELECT c.id, c.deleted_at IS NOT NULL AS chat_deleted,
        ct.deleted_at IS NOT NULL AND ct.merged_into_id IS NULL AS contact_deleted
      INTO found_chat
    FROM chat c LEFT JOIN contact ct ON ct.id = c.contact_id
    WHERE c.device_id = p_device_id AND c.jid IN (p_jid, digits || '@s.whatsapp.net')
    ORDER BY c.jid IS NOT DISTINCT FROM p_jid DESC, c.id
    LIMIT 1;
    has_chat := FOUND;
    IF has_chat AND NOT found_chat.contact_deleted THEN
      RETURN found_chat.chat_deleted;
    END IF;
    -- A group is nobody's contact.
    IF p_jid LIKE '%@g.us' THEN
      RETURN false;
    END IF;
  END IF;

  CASE dev.type
    WHEN 'WHATSAPP' THEN
      strong_type := 'LID'; weak_type := 'PHONE';
      strong_value := NULLIF(btrim(p_lid), ''); weak_value := digits;
    WHEN 'WHATSAPP_OFFICIAL' THEN
      strong_type := 'BSUID'; weak_type := 'PHONE';
      strong_value := NULLIF(btrim(p_bsuid), ''); weak_value := digits;
      strong_scope := dev.official_account_id;
    ELSE
      strong_type := 'IGSID'; weak_type := 'IG_USERNAME';
      strong_value := NULLIF(btrim(p_igsid), '');
      weak_value := NULLIF(lower(btrim(p_username)), '');
      strong_scope := p_device_id;
  END CASE;
  SELECT COALESCE(l.strong_contact, l.weak_contact) INTO live_contact
  FROM person_live_contacts(dev.account_id, ch, strong_type, strong_scope, strong_value,
    weak_type, weak_value, digits) AS l;

  IF live_contact IS NULL THEN
    RETURN has_chat OR EXISTS (
      SELECT 1 FROM person_deleted_contacts(dev.account_id, ch, strong_type, strong_scope,
        strong_value, weak_type, weak_value, digits));
  END IF;
  IF EXISTS (SELECT 1 FROM chat c WHERE c.contact_id = live_contact
      AND c.device_id = p_device_id AND c.deleted_at IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM chat c WHERE c.contact_id = live_contact
      AND c.device_id = p_device_id AND c.deleted_at IS NULL)
  THEN
    RETURN true;
  END IF;
  PERFORM release_deleted_chats(p_device_id, p_jid, digits, p_bsuid, p_igsid, p_username);
  RETURN false;
END;
$$;

COMMIT;
