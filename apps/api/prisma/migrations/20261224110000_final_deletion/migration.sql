-- Deleting a contact or a chat is final (the user's rule; it replaces
-- pattern F and the revive of 4a). Nothing brings a deleted contact or chat
-- back: what the person sends to one is dropped before it is stored
-- (`inbound_dropped`), and only a conversation that a user starts gives the
-- person's identifiers to a new contact and a new chat
-- (`release_deleted_chats`, then `resolve_chat_contact`, which treats a
-- deleted contact as absent and takes its identities: `contact_merge` records
-- it as a HANDOVER). A deleted chat keeps its contact and its messages, and
-- its channel keys until a start releases them. The databases start empty:
-- plain DDL, in one transaction.

BEGIN;

-- A merge, or the identities a deleted contact gave up to a new one.
CREATE TYPE "contact_merge_kind" AS ENUM ('MERGE', 'HANDOVER');
ALTER TABLE "contact_merge" ADD COLUMN "kind" "contact_merge_kind" NOT NULL DEFAULT 'MERGE';

-- One live chat per contact and device: a deleted one stays with its contact,
-- and a new conversation of that person on the device is another chat.
DROP INDEX "chat_contact_id_device_id_key";
CREATE UNIQUE INDEX "chat_contact_live_key" ON "chat" ("contact_id", "device_id")
  WHERE "deleted_at" IS NULL;
CREATE INDEX "chat_contact_id_idx" ON "chat" ("contact_id");

-- A deleted chat may have given its keys up to a new chat of the person.
ALTER TABLE "chat" DROP CONSTRAINT "chat_identity_chk";
ALTER TABLE "chat" ADD CONSTRAINT "chat_identity_chk" CHECK (
  CASE type
    WHEN 'WHATSAPP' THEN (jid IS NOT NULL OR deleted_at IS NOT NULL)
      AND bsuid IS NULL AND igsid IS NULL AND username IS NULL AND close_window_at IS NULL
    WHEN 'WHATSAPP_OFFICIAL' THEN jid IS NULL AND igsid IS NULL AND NOT is_group
      AND (bsuid IS NOT NULL OR phone IS NOT NULL OR deleted_at IS NOT NULL)
    WHEN 'INSTAGRAM' THEN (igsid IS NOT NULL OR username IS NOT NULL OR deleted_at IS NOT NULL)
      AND jid IS NULL AND bsuid IS NULL AND phone IS NULL AND NOT is_group
    ELSE false
  END);

-- Two chats of one device are one person: as 20261223100000_chat_contact,
-- except that the chat that stays keeps its own `deleted_at` (both are live:
-- no writer merges a deleted chat).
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
    name = COALESCE(c.name, old.name),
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
  UPDATE chat SET
    jid = CASE
      WHEN gone.jid LIKE '%@lid' AND COALESCE(jid NOT LIKE '%@lid', true) THEN gone.jid
      ELSE jid END,
    phone = COALESCE(phone, gone.phone),
    bsuid = COALESCE(bsuid, gone.bsuid),
    igsid = COALESCE(igsid, gone.igsid),
    username = COALESCE(username, gone.username)
  WHERE id = p_into;
END;
$$;

-- Two live contacts that a channel shows to be one person: as
-- 20261223100000_chat_contact, without bringing anything back. Only live
-- contacts merge (`resolve_chat_contact` never offers a deleted one), and only
-- their live chats of one device become one; a deleted chat moves to the
-- contact that stays as it is.
CREATE OR REPLACE FUNCTION merge_contacts(p_from text, p_into text, p_trigger_chat text)
RETURNS void
LANGUAGE plpgsql
SET search_path FROM CURRENT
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
END;
$$;

-- The bridge and the rule lose `p_revive`: nothing comes back.
DROP FUNCTION link_chat_contact(text, text, boolean);
DROP FUNCTION resolve_chat_contact(text, text, text, text, text, text, text, text, boolean);

-- The calling code of a phone a channel gave, when the digits are a number
-- the contact may hold (as `resolve_chat_contact` of 4a checked it inline).
CREATE FUNCTION contact_phone_code(p_digits text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path FROM CURRENT
AS $$
DECLARE
  code text;
BEGIN
  IF p_digits IS NULL THEN
    RETURN NULL;
  END IF;
  code := phone_calling_code(p_digits);
  IF code IS NULL OR length(p_digits) NOT BETWEEN 8 AND 15
    OR length(p_digits) - length(code) < 4 THEN
    RETURN NULL;
  END IF;
  RETURN code;
END;
$$;

-- The live contacts a channel's identifiers name: the strong identifier's,
-- and the weak one's, else the live contact that holds the phone. One lookup,
-- the same for `resolve_chat_contact` (which links) and `inbound_dropped`
-- (which decides whether a message is kept): a deleted contact is absent.
-- The weak holder is not this person when it holds another strong identifier
-- of the channel (another LID, BSUID of the scope, or IGSID) and not this one:
-- a phone or username that moved on. Then only the strong one counts.
CREATE FUNCTION person_live_contacts(
  p_account_id text,
  p_channel messaging_channel,
  p_strong_type messaging_identifier_type,
  p_strong_scope text,
  p_strong text,
  p_weak_type messaging_identifier_type,
  p_weak text,
  p_digits text
)
RETURNS TABLE (strong_contact text, weak_contact text)
LANGUAGE plpgsql STABLE
SET search_path FROM CURRENT
AS $$
BEGIN
  SELECT i.contact_id INTO strong_contact FROM messaging_identity i
  JOIN contact c ON c.id = i.contact_id AND c.deleted_at IS NULL
  WHERE i.account_id = p_account_id AND i.channel = p_channel
    AND i.identifier_type = p_strong_type AND i.scope = p_strong_scope
    AND i.external_id = p_strong;
  SELECT i.contact_id INTO weak_contact FROM messaging_identity i
  JOIN contact c ON c.id = i.contact_id AND c.deleted_at IS NULL
  WHERE i.account_id = p_account_id AND i.channel = p_channel
    AND i.identifier_type = p_weak_type AND i.scope = '' AND i.external_id = p_weak;
  IF weak_contact IS NULL AND p_weak_type = 'PHONE' AND contact_phone_code(p_digits) IS NOT NULL THEN
    SELECT c.id INTO weak_contact
    FROM phone p JOIN contact c ON c.phone_id = p.id
    WHERE p.account_id = p_account_id AND p.owner_type = 'CONTACT'
      AND p.e164 = '+' || p_digits AND c.deleted_at IS NULL;
  END IF;
  IF weak_contact IS DISTINCT FROM strong_contact AND p_strong IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM messaging_identity
      WHERE contact_id = weak_contact AND channel = p_channel AND identifier_type = p_strong_type
        AND (scope = p_strong_scope OR p_weak_type = 'IG_USERNAME') AND external_id <> p_strong)
    AND NOT EXISTS (
      SELECT 1 FROM messaging_identity
      WHERE contact_id = weak_contact AND channel = p_channel AND identifier_type = p_strong_type
        AND scope = p_strong_scope AND external_id = p_strong)
  THEN
    weak_contact := NULL;
  END IF;
  RETURN NEXT;
END;
$$;

-- The deleted contacts (not merged) that still hold one of these
-- identifiers, or the phone.
CREATE FUNCTION person_deleted_contacts(
  p_account_id text,
  p_channel messaging_channel,
  p_strong_type messaging_identifier_type,
  p_strong_scope text,
  p_strong text,
  p_weak_type messaging_identifier_type,
  p_weak text,
  p_digits text
)
RETURNS TABLE (contact_id text)
LANGUAGE sql STABLE
SET search_path FROM CURRENT
AS $$
  SELECT i.contact_id FROM messaging_identity i
  JOIN contact c ON c.id = i.contact_id AND c.deleted_at IS NOT NULL AND c.merged_into_id IS NULL
  WHERE i.account_id = p_account_id AND i.channel = p_channel
    AND ((i.identifier_type = p_strong_type AND i.scope = p_strong_scope AND i.external_id = p_strong)
      OR (i.identifier_type = p_weak_type AND i.scope = '' AND i.external_id = p_weak))
  UNION
  SELECT c.id FROM phone p JOIN contact c ON c.phone_id = p.id
  WHERE p_weak_type = 'PHONE' AND p.account_id = p_account_id AND p.owner_type = 'CONTACT'
    AND p.e164 = '+' || p_digits AND c.deleted_at IS NOT NULL AND c.merged_into_id IS NULL;
$$;

-- The contact of a live person chat, as 20261223100000_chat_contact, with the
-- rule of final deletion: a deleted contact is absent (`person_live_contacts`).
-- A deleted contact that still holds one of the identifiers, or the phone,
-- gives all its identities of the channel, and the phone, to the contact this
-- finds or creates (recorded as a HANDOVER in `contact_merge`), and it never
-- merges. Only a conversation a user starts, or a message for a person a live
-- contact holds again (`inbound_dropped`), reaches a deleted one. A deleted
-- chat is never linked again: nothing for it.
CREATE FUNCTION resolve_chat_contact(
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
  lock_key text;
  handed record;
  moved text[];
BEGIN
  SELECT id, account_id, device_id, type, is_group, deleted_at INTO chat_row
  FROM chat WHERE id = p_chat_id FOR UPDATE;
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

  FOR lock_key IN
    SELECT k FROM unnest(ARRAY[
      CASE WHEN strong_value IS NOT NULL THEN
        concat_ws(':', 'contact-identity', chat_row.account_id, ch, strong_type, strong_scope, strong_value) END,
      CASE WHEN p_previous_bsuid IS NOT NULL AND strong_type = 'BSUID' THEN
        concat_ws(':', 'contact-identity', chat_row.account_id, ch, strong_type, strong_scope, p_previous_bsuid) END,
      CASE WHEN weak_value IS NOT NULL THEN
        concat_ws(':', 'contact-identity', chat_row.account_id, ch, weak_type, '', weak_value) END,
      CASE WHEN calling_code IS NOT NULL THEN
        concat_ws(':', 'contact-phone', chat_row.account_id, digits) END
    ]) AS k
    WHERE k IS NOT NULL
    ORDER BY k
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(lock_key, 0));
  END LOOP;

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

  INSERT INTO messaging_identity (account_id, contact_id, channel, identifier_type, scope, external_id, display_name)
  SELECT chat_row.account_id, survivor, ch, t, s, v, display
  FROM (VALUES (strong_type, strong_scope, strong_value), (weak_type, '', weak_value)) AS i(t, s, v)
  WHERE v IS NOT NULL
  ON CONFLICT (account_id, channel, identifier_type, scope, external_id) DO UPDATE SET
    contact_id = EXCLUDED.contact_id,
    display_name = COALESCE(EXCLUDED.display_name, messaging_identity.display_name),
    updated_at = now()
  WHERE messaging_identity.contact_id <> EXCLUDED.contact_id
    OR messaging_identity.display_name IS DISTINCT FROM COALESCE(EXCLUDED.display_name, messaging_identity.display_name);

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

CREATE FUNCTION link_chat_contact(p_chat_id text, p_previous_bsuid text DEFAULT NULL)
RETURNS TABLE (linked_contact_id text, linked_chat_id text)
LANGUAGE sql
SET search_path FROM CURRENT
AS $$
  SELECT r.linked_contact_id, r.linked_chat_id
  FROM chat c,
    LATERAL resolve_chat_contact(
      c.id,
      CASE WHEN c.jid LIKE '%@lid' THEN split_part(c.jid, '@', 1) END,
      COALESCE(c.phone, CASE WHEN c.jid LIKE '%@s.whatsapp.net' THEN split_part(c.jid, '@', 1) END),
      c.bsuid,
      c.igsid,
      c.username,
      c.name,
      p_previous_bsuid) AS r
  WHERE c.id = p_chat_id AND NOT c.is_group;
$$;

-- A user starts a conversation with a person the device has a deleted chat
-- of: that chat gives its channel keys up, so the writer creates a new chat
-- (and `resolve_chat_contact`, a new contact when the old one was deleted).
-- The deleted chat keeps its messages and its contact. It is found by any key
-- of the person: its own (the JID, the phone of a LID chat, the BSUID, the
-- IGSID, the username), or because its contact holds one of these
-- identifiers or the phone (a LID chat, for a start by the phone JID).
CREATE FUNCTION release_deleted_chats(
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
    FROM device d WHERE d.id = p_device_id
  ), holders AS (
    SELECT i.contact_id FROM messaging_identity i, k
    WHERE i.account_id = k.account_id AND i.channel = k.channel
      AND ((i.identifier_type = 'LID' AND i.external_id = k.lid)
        OR (i.identifier_type = 'PHONE' AND i.external_id = k.digits)
        OR (i.identifier_type = 'BSUID' AND i.external_id = p_bsuid)
        OR (i.identifier_type = 'IGSID' AND i.external_id = p_igsid)
        OR (i.identifier_type = 'IG_USERNAME' AND i.external_id = k.username))
    UNION
    SELECT c.id FROM phone p JOIN contact c ON c.phone_id = p.id, k
    WHERE p.account_id = k.account_id AND p.owner_type = 'CONTACT'
      AND p.e164 = '+' || k.digits
  ), gone AS (
    SELECT c.id FROM chat c, k
    WHERE c.device_id = k.device_id AND c.deleted_at IS NOT NULL
      AND (c.jid IN (p_jid, k.digits || '@s.whatsapp.net')
        OR c.phone = k.digits
        OR c.bsuid = p_bsuid
        OR c.igsid = p_igsid
        OR lower(c.username) = k.username
        OR c.contact_id IN (SELECT contact_id FROM holders))
    ORDER BY c.id
    FOR UPDATE OF c)
  UPDATE chat SET jid = NULL, phone = NULL, bsuid = NULL, igsid = NULL, username = NULL,
    updated_at = now()
  FROM gone WHERE chat.id = gone.id;
$$;

-- Whether what a person sends to a device must be dropped: it is for a chat
-- or a contact that was deleted. Deleting is final, but it blocks only while
-- no live contact holds the person: when one does (the user imported or
-- created them again), what they send is kept and goes to that contact.
--
-- The chat is the one its writer would write (WhatsApp: the JID, else the
-- phone JID, else the chat that has the phone; official: the BSUID, else the
-- phone; Instagram: the IGSID, else the chat that only has the username).
-- A delete that commits after this check is caught when the message is
-- inserted (`message_live_chat`). A deleted chat whose contact is live (or that has none: a group)
-- drops it. A chat whose contact was deleted drops it unless a live contact
-- holds the person (`person_live_contacts`, the lookup `resolve_chat_contact`
-- makes). With no chat: the live contact the identifiers name, else a deleted
-- one drops it. A live contact drops it only when its chat of the device was
-- deleted and it has no live one there (the phone JID of a deleted LID chat).
--
-- When it is kept, the deleted chats of the person give their keys up
-- (`release_deleted_chats`), so the writer makes a new chat rather than write
-- into one of them.
CREATE FUNCTION inbound_dropped(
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
  has_chat boolean;
BEGIN
  SELECT d.id, d.account_id, d.type, o.official_account_id INTO dev
  FROM device d LEFT JOIN device_whatsapp_official o ON o.device_id = d.id
  WHERE d.id = p_device_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  ch := chat_channel(dev.type);

  SELECT c.id, c.deleted_at IS NOT NULL AS chat_deleted,
      ct.deleted_at IS NOT NULL AND ct.merged_into_id IS NULL AS contact_deleted
    INTO found_chat
  FROM chat c LEFT JOIN contact ct ON ct.id = c.contact_id
  WHERE c.device_id = p_device_id AND CASE dev.type
    WHEN 'WHATSAPP' THEN c.jid IN (p_jid, digits || '@s.whatsapp.net') OR c.phone = digits
    WHEN 'WHATSAPP_OFFICIAL' THEN c.bsuid = p_bsuid OR c.phone = digits
    WHEN 'INSTAGRAM' THEN c.igsid = p_igsid
      OR (c.igsid IS NULL AND lower(c.username) = lower(p_username))
    ELSE false END
  ORDER BY CASE dev.type
      WHEN 'WHATSAPP' THEN c.jid IS NOT DISTINCT FROM p_jid
      WHEN 'WHATSAPP_OFFICIAL' THEN c.bsuid IS NOT DISTINCT FROM p_bsuid
      ELSE c.igsid IS NOT DISTINCT FROM p_igsid END DESC,
    c.jid IS NOT DISTINCT FROM digits || '@s.whatsapp.net' DESC,
    c.id
  LIMIT 1;
  has_chat := FOUND;
  IF has_chat AND NOT found_chat.contact_deleted THEN
    RETURN found_chat.chat_deleted;
  END IF;
  -- A group is nobody's contact.
  IF p_jid LIKE '%@g.us' THEN
    RETURN false;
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

-- No message is ever stored in a deleted chat. `inbound_dropped` decides
-- before the writer runs; this closes the gap of a delete that commits
-- between that check and the insert. The chat is read locked, as the update
-- of its preview that follows locks it anyway: a delete in flight is waited
-- for, and a later one waits for this message, then deletes it with its chat. The writers take the error (SQLSTATE PD001)
-- as a drop.
CREATE FUNCTION message_live_chat() RETURNS trigger
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
BEGIN
  IF (SELECT deleted_at FROM chat WHERE id = NEW.chat_id FOR NO KEY UPDATE) IS NOT NULL THEN
    RAISE EXCEPTION 'message for a deleted chat' USING ERRCODE = 'PD001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "message_live_chat"
  BEFORE INSERT ON "message"
  FOR EACH ROW EXECUTE FUNCTION message_live_chat();

-- A deleted chat no longer tells the inbox anything (a contact renamed by an
-- import, a photo): as 20261224100000_chat_reads_contact, live chats only.
CREATE OR REPLACE FUNCTION contact_live() RETURNS trigger
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
BEGIN
  PERFORM live_event(c.account_id, 'chat.updated', c.device_id, c.id, NULL)
  FROM chat c WHERE c.contact_id = NEW.id AND c.deleted_at IS NULL;
  RETURN NULL;
END $$;

-- The photo loop takes the contacts due first, oldest check first, then the
-- newest live chat of each (`claimAvatarChecksInternal`).
CREATE INDEX "contact_avatar_due_idx" ON "contact" ("avatar_checked_at" ASC NULLS FIRST, "id")
  WHERE "deleted_at" IS NULL;

COMMIT;
