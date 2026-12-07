-- Baseline of the schema, squashed in December 2026 from every migration before
-- it, with all databases emptied. It is a schema-only pg_dump of what those
-- migrations built, so the hand-written parts (extensions, functions, triggers,
-- partial indexes, CHECKs, generated columns) are here as they were.
-- Frozen: every change from now on is a new migration after this one.

SET standard_conforming_strings = on;
-- Function bodies refer to tables created further down.
SET check_function_bodies = false;

--
-- Name: btree_gin; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gin WITH SCHEMA public;

--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

--
-- Name: api_token_recipient_rule; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.api_token_recipient_rule AS ENUM (
    'anyone',
    'known'
);

--
-- Name: contact_import_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.contact_import_status AS ENUM (
    'PENDING',
    'PROCESSING',
    'COMPLETED',
    'FAILED',
    'CANCELED'
);

--
-- Name: contact_merge_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.contact_merge_kind AS ENUM (
    'MERGE',
    'HANDOVER'
);

--
-- Name: contact_name_source; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.contact_name_source AS ENUM (
    'CHANNEL',
    'USER'
);

--
-- Name: contact_source; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.contact_source AS ENUM (
    'CHANNEL',
    'MANUAL',
    'MCP',
    'API',
    'IMPORT'
);

--
-- Name: deal_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.deal_status AS ENUM (
    'OPEN',
    'WON',
    'LOST'
);

--
-- Name: device_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.device_status AS ENUM (
    'DISCONNECTED',
    'CONNECTING',
    'QR_PENDING',
    'CONNECTED',
    'LOGGED_OUT',
    'REPLACED',
    'TEMP_BANNED',
    'BANNED',
    'CLIENT_OUTDATED',
    'NEEDS_OPERATOR'
);

--
-- Name: device_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.device_type AS ENUM (
    'WHATSAPP',
    'WHATSAPP_OFFICIAL',
    'INSTAGRAM'
);

--
-- Name: email_campaign_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.email_campaign_status AS ENUM (
    'DRAFT',
    'SCHEDULED',
    'SENDING',
    'PAUSED',
    'COMPLETED',
    'CANCELED'
);

--
-- Name: email_connection_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.email_connection_status AS ENUM (
    'ACTIVE',
    'INVALID',
    'PAUSED'
);

--
-- Name: email_recipient_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.email_recipient_status AS ENUM (
    'QUEUED',
    'SENDING',
    'SENT',
    'DELIVERED',
    'BOUNCED',
    'COMPLAINED',
    'FAILED',
    'SUPPRESSED',
    'SKIPPED'
);

--
-- Name: media_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.media_status AS ENUM (
    'PENDING',
    'STORED',
    'FAILED',
    'UNAVAILABLE',
    'NOT_STORED'
);

--
-- Name: message_content_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.message_content_type AS ENUM (
    'text',
    'image',
    'audio',
    'video',
    'document',
    'sticker',
    'reaction',
    'location',
    'contact',
    'template',
    'interactive',
    'system',
    'unsupported',
    'comment',
    'mention',
    'share',
    'revoke'
);

--
-- Name: message_deleted_scope; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.message_deleted_scope AS ENUM (
    'EVERYONE',
    'ME'
);

--
-- Name: message_direction; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.message_direction AS ENUM (
    'INBOUND',
    'OUTBOUND'
);

--
-- Name: message_source; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.message_source AS ENUM (
    'dashboard',
    'api',
    'mcp',
    'phone'
);

--
-- Name: message_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.message_status AS ENUM (
    'PENDING',
    'SENDING',
    'UNCERTAIN',
    'SERVER_ACK',
    'DELIVERY_ACK',
    'READ',
    'PLAYED',
    'FAILED'
);

--
-- Name: messaging_channel; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.messaging_channel AS ENUM (
    'WHATSAPP_WEB',
    'WHATSAPP_CLOUD',
    'INSTAGRAM'
);

--
-- Name: messaging_identifier_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.messaging_identifier_type AS ENUM (
    'LID',
    'PHONE',
    'BSUID',
    'IGSID',
    'IG_USERNAME'
);

--
-- Name: official_device_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.official_device_status AS ENUM (
    'PENDING_WEBHOOK',
    'ACTIVE',
    'CREDENTIALS_INVALID',
    'BLOCKED'
);

--
-- Name: phone_owner; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.phone_owner AS ENUM (
    'USER',
    'CONTACT'
);

--
-- Name: pipeline_stage_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.pipeline_stage_kind AS ENUM (
    'ENTRY',
    'CUSTOM',
    'EXIT'
);

--
-- Name: tag_color; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tag_color AS ENUM (
    'blue',
    'sky',
    'teal',
    'green',
    'purple',
    'pink',
    'red',
    'gray'
);

--
-- Name: user_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_status AS ENUM (
    'ACTIVE',
    'PENDING'
);

--
-- Name: webhook_delivery_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.webhook_delivery_status AS ENUM (
    'PENDING',
    'DELIVERED',
    'DEAD'
);

--
-- Name: chat_channel(public.device_type); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.chat_channel(p_type public.device_type) RETURNS public.messaging_channel
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE p_type
    WHEN 'WHATSAPP' THEN 'WHATSAPP_WEB'::messaging_channel
    WHEN 'WHATSAPP_OFFICIAL' THEN 'WHATSAPP_CLOUD'::messaging_channel
    WHEN 'INSTAGRAM' THEN 'INSTAGRAM'::messaging_channel
  END;
$$;

--
-- Name: chat_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.chat_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM live_event(NEW.account_id, 'chat.updated', NEW.device_id, NEW.id, NULL);
  RETURN NULL;
END $$;

--
-- Name: chat_person_contact(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.chat_person_contact() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM chat WHERE id = NEW.id AND NOT is_group AND contact_id IS NULL) THEN
    RAISE EXCEPTION 'a person chat has no contact'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'chat_person_contact';
  END IF;
  RETURN NULL;
END $$;

--
-- Name: contact_deals(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.contact_deals() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.merged_into_id IS NOT NULL THEN
    -- The contact that stays is locked while the deals move: a delete of it
    -- running now waits for this one (and its trigger takes them), or ran
    -- first, and then the deals go with this contact. NO KEY UPDATE, the lock
    -- `merge_contacts` takes on it next anyway: two merges into one contact
    -- wait for each other instead of deadlocking on an upgrade.
    PERFORM 1 FROM contact
    WHERE id = NEW.merged_into_id AND deleted_at IS NULL
    FOR NO KEY UPDATE;
    IF FOUND THEN
      UPDATE deal SET contact_id = NEW.merged_into_id, updated_at = now()
      WHERE contact_id = NEW.id;
      RETURN NULL;
    END IF;
  END IF;
  DELETE FROM deal WHERE contact_id = NEW.id;
  RETURN NULL;
END;
$$;

--
-- Name: contact_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.contact_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM live_event(c.account_id, 'chat.updated', c.device_id, c.id, NULL)
  FROM chat c WHERE c.contact_id = NEW.id AND c.deleted_at IS NULL;
  RETURN NULL;
END $$;

--
-- Name: contact_phone_code(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.contact_phone_code(p_digits text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public'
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

--
-- Name: contact_search_text(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.contact_search_text(name text, email text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT search_fold(coalesce(name, '') || ' ' || coalesce(email, ''));
$$;

--
-- Name: deal_changed_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.deal_changed_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM pg_notify('live_events', json_build_object(
    'a', c.account_id, 't', 'deal.updated', 'p', c.pipeline_id
  )::text)
  FROM (SELECT DISTINCT account_id, pipeline_id FROM changed) c;
  RETURN NULL;
END $$;

--
-- Name: device_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.device_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM live_event(OLD.account_id, 'device.updated', OLD.id, NULL, NULL);
  ELSE
    PERFORM live_event(NEW.account_id, 'device.updated', NEW.id, NULL, NULL);
  END IF;
  RETURN NULL;
END $$;

--
-- Name: device_status_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.device_status_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM live_event(d.account_id, 'device.updated', d.id, NULL, NULL)
  FROM device d WHERE d.id = NEW.device_id;
  RETURN NULL;
END $$;

--
-- Name: email_campaign_changed_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.email_campaign_changed_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM email_campaign_live(c.account_id, c.id)
  FROM (SELECT DISTINCT account_id, id FROM changed) c;
  RETURN NULL;
END $$;

--
-- Name: email_campaign_live(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.email_campaign_live(p_account text, p_campaign text) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public'
    AS $$
  SELECT pg_notify('live_events', json_build_object(
    'a', p_account, 't', 'email_campaign.updated', 'e', p_campaign
  )::text)
$$;

--
-- Name: email_recipient_changed_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.email_recipient_changed_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM email_campaign_live(r.account_id, r.campaign_id)
  FROM (SELECT DISTINCT account_id, campaign_id FROM changed) r;
  RETURN NULL;
END $$;

--
-- Name: identity_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.identity_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM live_event(c.account_id, 'chat.updated', c.device_id, c.id, NULL)
  FROM chat c
  WHERE c.contact_id = NEW.contact_id AND c.deleted_at IS NULL
    AND chat_channel(c.type) = NEW.channel;
  RETURN NULL;
END $$;

--
-- Name: inbound_dropped(text, text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inbound_dropped(p_device_id text, p_jid text, p_lid text, p_phone text, p_bsuid text, p_igsid text, p_username text) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'public'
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

--
-- Name: kept_chat(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kept_chat(a text, b text, prefer text) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT id FROM chat WHERE id IN (a, b)
  ORDER BY COALESCE(jid LIKE '%@lid', false) DESC, (id = prefer) DESC, created_at, id
  LIMIT 1;
$$;

--
-- Name: link_whatsapp_chat(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.link_whatsapp_chat(p_chat_id text, p_phone text, p_display_name text) RETURNS TABLE(linked_contact_id text, linked_chat_id text)
    LANGUAGE sql
    SET search_path TO 'public'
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

--
-- Name: live_event(text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.live_event(p_account text, p_type text, p_device text, p_chat text, p_message text) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public'
    AS $$
  SELECT pg_notify('live_events', json_strip_nulls(json_build_object(
    'a', p_account, 't', p_type, 'd', p_device, 'c', p_chat, 'm', p_message
  ))::text)
$$;

--
-- Name: lock_person_keys(text, public.messaging_channel, public.messaging_identifier_type, text, text, text, public.messaging_identifier_type, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lock_person_keys(p_account_id text, p_channel public.messaging_channel, p_strong_type public.messaging_identifier_type, p_strong_scope text, p_strong text, p_previous_bsuid text, p_weak_type public.messaging_identifier_type, p_weak text, p_digits text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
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

--
-- Name: lock_whatsapp_person(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lock_whatsapp_person(p_device_id text, p_jid text, p_phone text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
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

--
-- Name: merge_contacts(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merge_contacts(p_from text, p_into text, p_trigger_chat text) RETURNS void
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
END;
$$;

--
-- Name: merge_person_chats(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merge_person_chats(p_from text, p_into text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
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

--
-- Name: message; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.message (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    device_id text NOT NULL,
    chat_id text NOT NULL,
    type public.message_direction NOT NULL,
    content_type public.message_content_type NOT NULL,
    content text NOT NULL,
    raw text,
    has_media boolean DEFAULT false NOT NULL,
    media_mime_type text,
    media_size integer,
    wa_message_id text,
    sender_jid text,
    sender_name text,
    source public.message_source,
    sent_by_user_id text,
    reply_to_message_id text,
    is_forwarded boolean DEFAULT false NOT NULL,
    template_id text,
    status public.message_status,
    occurred_at timestamp(3) without time zone NOT NULL,
    delivered_at timestamp(3) without time zone,
    read_at timestamp(3) without time zone,
    played_at timestamp(3) without time zone,
    failed_at timestamp(3) without time zone,
    error_code integer,
    error_reason text,
    error_details text,
    pricing_category text,
    pricing_type text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at timestamp(3) without time zone,
    edited_at timestamp(3) without time zone,
    deleted_scope public.message_deleted_scope,
    outgoing text,
    idempotency_key text,
    request_hash text,
    attempts integer DEFAULT 0 NOT NULL,
    send_after timestamp(3) without time zone,
    expires_at timestamp(3) without time zone,
    is_first_contact boolean DEFAULT false NOT NULL,
    media_status public.media_status,
    media_key text,
    media_attempts integer DEFAULT 0 NOT NULL,
    media_next_at timestamp(3) without time zone,
    target_wa_message_id text,
    CONSTRAINT message_deleted_scope_chk CHECK (((deleted_at IS NULL) = (deleted_scope IS NULL))),
    CONSTRAINT message_error_chk CHECK ((((error_code IS NULL) AND (error_reason IS NULL) AND (error_details IS NULL)) OR (type = 'INBOUND'::public.message_direction) OR (status = 'FAILED'::public.message_status))),
    CONSTRAINT message_outbound_chk CHECK (((type = 'OUTBOUND'::public.message_direction) OR ((status IS NULL) AND (source IS NULL) AND (sent_by_user_id IS NULL) AND (wa_message_id IS NOT NULL)))),
    CONSTRAINT message_template_chk CHECK (((template_id IS NULL) OR (content_type = 'template'::public.message_content_type)))
);

--
-- Name: message_is_unread(public.message); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.message_is_unread(m public.message) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  SELECT m."type" = 'INBOUND' AND m."read_at" IS NULL
    AND m."content_type" NOT IN ('reaction', 'system');
$$;

--
-- Name: message_live(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.message_live() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.content_type = 'revoke' THEN
    RETURN NULL;
  END IF;
  IF current_setting('pingo.history_import', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF NEW.content_type = 'reaction' THEN
    IF TG_OP = 'INSERT'
      OR OLD.status IS DISTINCT FROM NEW.status
      OR OLD.content IS DISTINCT FROM NEW.content THEN
      PERFORM live_event(
        NEW.account_id, 'message.reaction', NEW.device_id, NEW.chat_id,
        COALESCE(NEW.reply_to_message_id, (
          SELECT t.id FROM message t
          WHERE t.chat_id = NEW.chat_id
            AND t.wa_message_id = NEW.target_wa_message_id)));
    END IF;
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_notify('live_events', json_strip_nulls(json_build_object(
      'a', NEW.account_id, 't', 'message.created', 'd', NEW.device_id,
      'c', NEW.chat_id, 'm', NEW.id,
      'r', CASE NEW.type WHEN 'INBOUND' THEN 'in' ELSE 'out' END
    ))::text);
    RETURN NULL;
  END IF;
  IF OLD.media_status IS DISTINCT FROM NEW.media_status THEN
    PERFORM live_event(
      NEW.account_id, 'media.updated', NEW.device_id, NEW.chat_id, NEW.id);
  END IF;
  IF OLD.status IS DISTINCT FROM NEW.status
    OR OLD.content IS DISTINCT FROM NEW.content
    OR OLD.content_type IS DISTINCT FROM NEW.content_type
    OR OLD.edited_at IS DISTINCT FROM NEW.edited_at
    OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at THEN
    PERFORM live_event(
      NEW.account_id, 'message.updated', NEW.device_id, NEW.chat_id, NEW.id);
  END IF;
  RETURN NULL;
END $$;

--
-- Name: message_live_chat(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.message_live_chat() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF (SELECT deleted_at FROM chat WHERE id = NEW.chat_id FOR NO KEY UPDATE) IS NOT NULL THEN
    RAISE EXCEPTION 'message for a deleted chat' USING ERRCODE = 'PD001';
  END IF;
  RETURN NEW;
END $$;

--
-- Name: message_search_text(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.message_search_text(content text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
DECLARE
  c jsonb;
BEGIN
  IF content IS NULL OR left(content, 1) <> '{' THEN
    RETURN NULL;
  END IF;
  BEGIN
    c := content::jsonb;
  EXCEPTION WHEN others THEN
    RETURN NULL;
  END;
  -- Only letters and digits make words, as `searchWords` splits a search:
  -- otherwise "+55", "-1234" and "foo@bar.com" would be words of their own.
  RETURN NULLIF(btrim(regexp_replace(search_fold(concat_ws(' ',
    c ->> 'text',
    c #>> '{media,fileName}',
    c #>> '{location,name}',
    c #>> '{location,address}',
    c #>> '{contact,name}',
    (SELECT string_agg(card ->> 'name', ' ')
     FROM jsonb_array_elements(CASE jsonb_typeof(c -> 'contacts')
       WHEN 'array' THEN c -> 'contacts' ELSE '[]'::jsonb END) card),
    (SELECT string_agg(button ->> 'title', ' ')
     FROM jsonb_array_elements(CASE jsonb_typeof(c #> '{interactive,buttons}')
       WHEN 'array' THEN c #> '{interactive,buttons}' ELSE '[]'::jsonb END) button),
    c #>> '{reply,title}')), '[^[:alnum:]]+', ' ', 'g')), '');
END $$;

--
-- Name: message_snapshot(public.message); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.message_snapshot(m public.message) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'id', m."id",
    'type', m."type",
    'contentType', m."content_type",
    'senderName', m."sender_name",
    'status', m."status",
    'content', m."content",
    'occurredAt', to_char(m."occurred_at", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'errorCode', m."error_code",
    'errorReason', m."error_reason",
    'deletedScope', m."deleted_scope"
  );
$$;

--
-- Name: message_sync_chat(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.message_sync_chat() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  "was_unread" integer := 0;
  "is_unread" integer := 0;
  "moved" boolean := TG_OP = 'DELETE';
BEGIN
  IF TG_OP <> 'INSERT' THEN
    "was_unread" := "message_is_unread"(OLD)::integer;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    "is_unread" := "message_is_unread"(NEW)::integer;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    "moved" := OLD."chat_id" <> NEW."chat_id";
  END IF;

  -- A new message, a new state, or a message that moved to another chat. The
  -- same message passes the comparison, so its new state is copied. A
  -- reaction or a revoke is never the preview.
  IF TG_OP <> 'DELETE' AND NEW."content_type" NOT IN ('reaction', 'revoke') THEN
    UPDATE "chat"
    SET "last_message" = "message_snapshot"(NEW)
    WHERE "id" = NEW."chat_id"
      AND ("last_message" IS NULL
        OR ("last_message"->>'occurredAt', "last_message"->>'id')
          <= (to_char(NEW."occurred_at", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), NEW."id"))
      AND "last_message" IS DISTINCT FROM "message_snapshot"(NEW);
  END IF;

  IF "moved" THEN
    IF "is_unread" > 0 THEN
      UPDATE "chat" SET "unread_count" = "unread_count" + 1 WHERE "id" = NEW."chat_id";
    END IF;
    IF "was_unread" > 0 THEN
      UPDATE "chat" SET "unread_count" = GREATEST("unread_count" - 1, 0) WHERE "id" = OLD."chat_id";
    END IF;
  ELSIF "is_unread" <> "was_unread" THEN
    UPDATE "chat"
    SET "unread_count" = GREATEST("unread_count" + "is_unread" - "was_unread", 0)
    WHERE "id" = NEW."chat_id";
  END IF;

  -- The newest one left its chat: the newest of the others takes its place.
  IF "moved" THEN
    -- The lock comes first, in its own statement: the next one then sees a
    -- message that was saved while this one waited.
    PERFORM 1 FROM "chat"
    WHERE "id" = OLD."chat_id" AND "last_message"->>'id' = OLD."id"
    FOR UPDATE;

    IF FOUND THEN
      UPDATE "chat"
      SET "last_message" = (
        SELECT "message_snapshot"(m)
        FROM "message" m
        WHERE m."chat_id" = OLD."chat_id"
          AND m."content_type" NOT IN ('reaction', 'revoke')
        ORDER BY m."occurred_at" DESC, m."id" DESC
        LIMIT 1
      )
      WHERE "id" = OLD."chat_id";
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

--
-- Name: person_chat(text, text, text, text, text, text, text, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.person_chat(p_device_id text, p_phone text, p_bsuid text, p_igsid text, p_username text, p_display_name text, p_previous_bsuid text DEFAULT NULL::text, p_known_chat text DEFAULT NULL::text, p_inbound boolean DEFAULT false) RETURNS TABLE(linked_contact_id text, linked_chat_id text)
    LANGUAGE plpgsql
    SET search_path TO 'public'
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

--
-- Name: person_deleted_contacts(text, public.messaging_channel, public.messaging_identifier_type, text, text, public.messaging_identifier_type, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.person_deleted_contacts(p_account_id text, p_channel public.messaging_channel, p_strong_type public.messaging_identifier_type, p_strong_scope text, p_strong text, p_weak_type public.messaging_identifier_type, p_weak text, p_digits text) RETURNS TABLE(contact_id text)
    LANGUAGE sql STABLE
    SET search_path TO 'public'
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

--
-- Name: person_live_contacts(text, public.messaging_channel, public.messaging_identifier_type, text, text, public.messaging_identifier_type, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.person_live_contacts(p_account_id text, p_channel public.messaging_channel, p_strong_type public.messaging_identifier_type, p_strong_scope text, p_strong text, p_weak_type public.messaging_identifier_type, p_weak text, p_digits text) RETURNS TABLE(strong_contact text, weak_contact text)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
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

--
-- Name: phone_calling_code(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.phone_calling_code(digits text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT code FROM unnest(ARRAY[
    '1','7','20','27','30','31','32','33','34','36','39','40','41','43','44','45','46','47','48',
    '49','51','52','53','54','55','56','57','58','60','61','62','63','64','65','66','81','82','84',
    '86','90','91','92','93','94','95','98','211','212','213','216','218','220','221','222','223',
    '224','225','226','227','228','229','230','231','232','233','234','235','236','237','238','239',
    '240','241','242','243','244','245','246','247','248','249','250','251','252','253','254','255',
    '256','257','258','260','261','262','263','264','265','266','267','268','269','290','291','297',
    '298','299','350','351','352','353','354','355','356','357','358','359','370','371','372','373',
    '374','375','376','377','378','380','381','382','383','385','386','387','389','420','421','423',
    '500','501','502','503','504','505','506','507','508','509','590','591','592','593','594','595',
    '596','597','598','599','670','672','673','674','675','676','677','678','679','680','681','682',
    '683','685','686','687','688','689','690','691','692','800','808','850','852','853','855','856',
    '870','878','880','881','882','883','886','888','960','961','962','963','964','965','966','967',
    '968','970','971','972','973','974','975','976','977','979','992','993','994','995','996','998'
  ]) AS code
  WHERE digits LIKE code || '%'
  LIMIT 1;
$$;

--
-- Name: release_deleted_chats(text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.release_deleted_chats(p_device_id text, p_jid text, p_phone text, p_bsuid text, p_igsid text, p_username text) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public'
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

--
-- Name: resolve_chat_contact(text, text, text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resolve_chat_contact(p_chat_id text, p_lid text, p_phone text, p_bsuid text, p_igsid text, p_username text, p_display_name text, p_previous_bsuid text DEFAULT NULL::text) RETURNS TABLE(linked_contact_id text, linked_chat_id text)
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

--
-- Name: search_fold(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.search_fold(value text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$
  SELECT translate(lower(value),
    'áàâãäåéèêëíìîïóòôõöúùûüçñý',
    'aaaaaaeeeeiiiiooooouuuucny');
$$;

--
-- Name: account; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account (
    id text NOT NULL,
    name text NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL,
    deleted_at timestamp(3) without time zone
);

--
-- Name: api_token; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_token (
    id text NOT NULL,
    account_id text NOT NULL,
    name text DEFAULT 'API'::text NOT NULL,
    scopes text[],
    device_ids text[] DEFAULT ARRAY[]::text[],
    allowed_recipients text[] DEFAULT ARRAY[]::text[],
    allow_media_urls boolean DEFAULT false NOT NULL,
    token_hash text NOT NULL,
    token_prefix text NOT NULL,
    created_by_user_id text NOT NULL,
    last_used_at timestamp(3) without time zone,
    revoked_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    recipient_rule public.api_token_recipient_rule DEFAULT 'anyone'::public.api_token_recipient_rule NOT NULL,
    CONSTRAINT api_token_scopes_chk CHECK (((scopes IS NOT NULL) AND (cardinality(scopes) > 0) AND (scopes <@ ARRAY['read'::text, 'send'::text, 'contacts'::text])))
);

--
-- Name: chat; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    device_id text NOT NULL,
    type public.device_type DEFAULT 'WHATSAPP'::public.device_type NOT NULL,
    jid text,
    name text,
    is_group boolean DEFAULT false NOT NULL,
    unread_count integer DEFAULT 0 NOT NULL,
    last_message jsonb,
    last_message_at timestamp(3) without time zone,
    last_inbound_at timestamp(3) without time zone,
    close_window_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    avatar_checked_at timestamp(3) without time zone,
    avatar_key text,
    answered_at timestamp(3) without time zone,
    has_post_messages boolean DEFAULT false NOT NULL,
    waiting_since timestamp(3) without time zone,
    deleted_at timestamp(3) without time zone,
    announced_at timestamp(3) without time zone,
    reserved_until timestamp(3) without time zone,
    dismissed_at timestamp(3) without time zone,
    contact_id text,
    CONSTRAINT chat_contact_chk CHECK (((NOT is_group) OR (contact_id IS NULL))),
    CONSTRAINT chat_group_only_chk CHECK ((is_group OR ((name IS NULL) AND (avatar_key IS NULL) AND (avatar_checked_at IS NULL)))),
    CONSTRAINT chat_identity_chk CHECK (
CASE type
    WHEN 'WHATSAPP'::public.device_type THEN (((jid IS NOT NULL) OR (deleted_at IS NOT NULL)) AND (close_window_at IS NULL))
    ELSE ((jid IS NULL) AND (NOT is_group))
END)
);

--
-- Name: contact; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    name text NOT NULL,
    name_source public.contact_name_source DEFAULT 'USER'::public.contact_name_source NOT NULL,
    email text,
    phone_id text,
    avatar_key text,
    avatar_checked_at timestamp(3) without time zone,
    source public.contact_source NOT NULL,
    merged_into_id text,
    deleted_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT contact_email_lower_chk CHECK ((email = lower(email)))
);

--
-- Name: contact_import; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_import (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    status public.contact_import_status DEFAULT 'PENDING'::public.contact_import_status NOT NULL,
    file_name text NOT NULL,
    file bytea,
    mapping jsonb DEFAULT '{}'::jsonb NOT NULL,
    total_rows integer DEFAULT 0 NOT NULL,
    processed_rows integer DEFAULT 0 NOT NULL,
    created_count integer DEFAULT 0 NOT NULL,
    updated_count integer DEFAULT 0 NOT NULL,
    skipped_count integer DEFAULT 0 NOT NULL,
    failed_count integer DEFAULT 0 NOT NULL,
    error_code text,
    started_at timestamp(3) without time zone,
    completed_at timestamp(3) without time zone,
    deleted_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT contact_import_counts_chk CHECK (((created_count >= 0) AND (updated_count >= 0) AND (skipped_count >= 0) AND (failed_count >= 0) AND (processed_rows >= 0) AND (processed_rows <= total_rows) AND ((((created_count + updated_count) + skipped_count) + failed_count) <= processed_rows))),
    CONSTRAINT contact_import_file_size_chk CHECK (((file IS NULL) OR (octet_length(file) <= 5242880)))
);

--
-- Name: contact_merge; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_merge (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    from_contact_id text NOT NULL,
    into_contact_id text NOT NULL,
    identity_ids text[],
    chat_ids text[],
    merged_chat_ids text[],
    trigger_chat_id text,
    channel public.messaging_channel,
    email_dropped boolean DEFAULT false NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    kind public.contact_merge_kind DEFAULT 'MERGE'::public.contact_merge_kind NOT NULL
);

--
-- Name: contact_tag; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_tag (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    contact_id text NOT NULL,
    tag_id text NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: deal; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deal (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    pipeline_id text NOT NULL,
    stage_id text NOT NULL,
    contact_id text NOT NULL,
    status public.deal_status DEFAULT 'OPEN'::public.deal_status NOT NULL,
    "position" text NOT NULL COLLATE pg_catalog."C",
    stage_entered_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reopen_stage_id text,
    lost_reason text,
    closed_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    value_cents bigint,
    description text,
    CONSTRAINT deal_closed_chk CHECK (((status = 'OPEN'::public.deal_status) = (closed_at IS NULL))),
    CONSTRAINT deal_description_chk CHECK (((description IS NULL) OR (char_length(description) <= 20000))),
    CONSTRAINT deal_lost_reason_chk CHECK (((lost_reason IS NULL) OR ((status = 'LOST'::public.deal_status) AND (char_length(lost_reason) <= 120)))),
    CONSTRAINT deal_value_cents_chk CHECK (((value_cents IS NULL) OR ((value_cents >= 0) AND (value_cents <= '9999999999999'::bigint))))
);

--
-- Name: deal_lost_reason; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deal_lost_reason (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    label character varying(120) NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at timestamp(3) without time zone,
    CONSTRAINT deal_lost_reason_label_chk CHECK ((char_length(btrim((label)::text)) > 0))
);

--
-- Name: deal_tag; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deal_tag (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    deal_id text NOT NULL,
    tag_id text NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: device; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device (
    id text NOT NULL,
    account_id text NOT NULL,
    type public.device_type DEFAULT 'WHATSAPP'::public.device_type NOT NULL,
    name text NOT NULL,
    identifier text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL,
    signing_secret text NOT NULL,
    waiting_max_chats integer DEFAULT 10 NOT NULL,
    waiting_max_wait_minutes integer DEFAULT 15 NOT NULL,
    waiting_messages_per_chat integer DEFAULT 15 NOT NULL,
    avatar_key text,
    profile_about text,
    profile_checked_at timestamp(3) without time zone,
    profile_name text,
    profile_requested_at timestamp(3) without time zone,
    avatar_uploaded_at timestamp(3) without time zone,
    CONSTRAINT device_waiting_limits_chk CHECK ((((waiting_max_chats >= 1) AND (waiting_max_chats <= 100)) AND ((waiting_max_wait_minutes >= 1) AND (waiting_max_wait_minutes <= 120)) AND ((waiting_messages_per_chat >= 1) AND (waiting_messages_per_chat <= 50))))
);

--
-- Name: device_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_event (
    device_id text NOT NULL,
    seq integer NOT NULL,
    type text NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: device_event_stream; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_event_stream (
    device_id text NOT NULL,
    last_seq integer DEFAULT 0 NOT NULL,
    relayed_seq integer DEFAULT 0 NOT NULL,
    relayed_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: device_instagram; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_instagram (
    device_id text NOT NULL,
    type public.device_type DEFAULT 'INSTAGRAM'::public.device_type NOT NULL,
    account_id text NOT NULL,
    instagram_id text NOT NULL,
    username text NOT NULL,
    token_encrypted text NOT NULL,
    token_expires_at timestamp(3) without time zone,
    token_changed_at timestamp(3) without time zone NOT NULL,
    status public.official_device_status DEFAULT 'PENDING_WEBHOOK'::public.official_device_status NOT NULL,
    status_reason text,
    status_changed_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    first_webhook_at timestamp(3) without time zone,
    health_checked_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone NOT NULL,
    CONSTRAINT device_instagram_type_chk CHECK ((type = 'INSTAGRAM'::public.device_type))
);

--
-- Name: device_webhook; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_webhook (
    device_id text NOT NULL,
    hook text NOT NULL,
    url text,
    secret_encrypted text,
    enabled_at timestamp(3) without time zone
);

--
-- Name: device_whatsapp; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_whatsapp (
    device_id text NOT NULL,
    type public.device_type DEFAULT 'WHATSAPP'::public.device_type NOT NULL,
    status public.device_status DEFAULT 'DISCONNECTED'::public.device_status NOT NULL,
    status_reason text,
    status_code integer,
    status_changed_at timestamp(3) without time zone,
    resume_at timestamp(3) without time zone,
    wa_jid text,
    auto_connect boolean DEFAULT false NOT NULL,
    last_connected_at timestamp(3) without time zone,
    phone_last_seen_at timestamp(3) without time zone,
    outreach_paused_until timestamp(3) without time zone,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    sync_history boolean DEFAULT false NOT NULL,
    history_progress integer,
    history_progress_at timestamp(3) without time zone,
    recent_connections timestamp(3) without time zone[] DEFAULT (ARRAY[]::timestamp without time zone[])::timestamp(3) without time zone[],
    CONSTRAINT device_whatsapp_type_chk CHECK ((type = 'WHATSAPP'::public.device_type))
);

--
-- Name: device_whatsapp_official; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_whatsapp_official (
    device_id text NOT NULL,
    type public.device_type DEFAULT 'WHATSAPP_OFFICIAL'::public.device_type NOT NULL,
    official_account_id text NOT NULL,
    phone_number_id text NOT NULL,
    display_phone_number text NOT NULL,
    verified_name text,
    quality_rating text,
    status public.official_device_status DEFAULT 'PENDING_WEBHOOK'::public.official_device_status NOT NULL,
    status_reason text,
    status_changed_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    first_webhook_at timestamp(3) without time zone,
    health_checked_at timestamp(3) without time zone,
    updated_at timestamp(3) without time zone NOT NULL,
    account_id text NOT NULL,
    CONSTRAINT device_whatsapp_official_type_chk CHECK ((type = 'WHATSAPP_OFFICIAL'::public.device_type))
);

--
-- Name: email_campaign; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_campaign (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    name text NOT NULL,
    template_id text NOT NULL,
    subject text,
    html text,
    status public.email_campaign_status DEFAULT 'DRAFT'::public.email_campaign_status NOT NULL,
    paused_reason text,
    scheduled_at timestamp(3) without time zone,
    started_at timestamp(3) without time zone,
    completed_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT email_campaign_copy_chk CHECK (((status = ANY (ARRAY['DRAFT'::public.email_campaign_status, 'CANCELED'::public.email_campaign_status])) OR ((subject IS NOT NULL) AND (html IS NOT NULL)))),
    CONSTRAINT email_campaign_scheduled_chk CHECK (((status <> 'SCHEDULED'::public.email_campaign_status) OR (scheduled_at IS NOT NULL)))
);

--
-- Name: email_campaign_recipient; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_campaign_recipient (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    campaign_id text NOT NULL,
    contact_id text NOT NULL,
    email text NOT NULL,
    status public.email_recipient_status DEFAULT 'QUEUED'::public.email_recipient_status NOT NULL,
    error text,
    attempts integer DEFAULT 0 NOT NULL,
    provider_email_id text,
    sent_at timestamp(3) without time zone,
    delivered_at timestamp(3) without time zone,
    opened_at timestamp(3) without time zone,
    clicked_at timestamp(3) without time zone,
    bounced_at timestamp(3) without time zone,
    complained_at timestamp(3) without time zone,
    unsubscribed_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    opened_by_click boolean DEFAULT false NOT NULL,
    click_retracted_at timestamp(3) without time zone
);

--
-- Name: email_suppression; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_suppression (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    email text NOT NULL,
    reason text NOT NULL,
    source_recipient_id text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT email_suppression_email_lower_chk CHECK ((email = lower(email)))
);

--
-- Name: email_template; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_template (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    name text NOT NULL,
    subject text NOT NULL,
    html text NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at timestamp(3) without time zone
);

--
-- Name: email_verification_pin; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_verification_pin (
    id text NOT NULL,
    user_id text NOT NULL,
    pin_hash text NOT NULL,
    expires_at timestamp(3) without time zone NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    used_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: email_webhook_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_webhook_event (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    webhook_id text NOT NULL,
    type text NOT NULL,
    received_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: message_template; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.message_template (
    id text NOT NULL,
    official_account_id text NOT NULL,
    meta_template_id text NOT NULL,
    name text NOT NULL,
    language text NOT NULL,
    category text NOT NULL,
    status text NOT NULL,
    quality text,
    rejected_reason text,
    parameter_format text NOT NULL,
    components jsonb NOT NULL,
    removed_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL,
    changed_at timestamp(3) without time zone,
    imported_at timestamp(3) without time zone
);

--
-- Name: messaging_identity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messaging_identity (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    contact_id text NOT NULL,
    channel public.messaging_channel NOT NULL,
    identifier_type public.messaging_identifier_type NOT NULL,
    scope text DEFAULT ''::text NOT NULL,
    external_id text NOT NULL,
    display_name text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: millionsend_connector_auth; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.millionsend_connector_auth (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    api_key_encrypted text NOT NULL,
    api_key_last4 text NOT NULL,
    from_name text NOT NULL,
    from_email text NOT NULL,
    reply_to text,
    domain text NOT NULL,
    provider_domain_id text NOT NULL,
    domain_verified_at timestamp(3) without time zone,
    daily_limit integer DEFAULT 100 NOT NULL,
    status public.email_connection_status DEFAULT 'ACTIVE'::public.email_connection_status NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    paused_reason text,
    quota_resets_at timestamp(3) without time zone,
    send_lease_id text,
    send_lease_until timestamp(3) without time zone,
    send_retry_at timestamp(3) without time zone,
    webhook_id text,
    webhook_secret_encrypted text,
    webhook_registered_at timestamp(3) without time zone,
    webhook_error text,
    last_event_at timestamp(3) without time zone,
    deliverability_alert jsonb,
    deliverability_alert_at timestamp(3) without time zone,
    resumed_at timestamp(3) without time zone,
    plan_daily_limit integer NOT NULL
);

--
-- Name: password_reset_token; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_token (
    id text NOT NULL,
    user_id text NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp(3) without time zone NOT NULL,
    used_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: phone; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phone (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    country_code text NOT NULL,
    national_number text NOT NULL,
    e164 text NOT NULL,
    owner_type public.phone_owner DEFAULT 'CONTACT'::public.phone_owner NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: pipeline; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pipeline (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    group_id text NOT NULL,
    name text NOT NULL,
    "position" integer NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: pipeline_group; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pipeline_group (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    name text NOT NULL,
    color public.tag_color NOT NULL,
    emoji text NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    "position" integer NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: pipeline_stage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pipeline_stage (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    pipeline_id text NOT NULL,
    name text NOT NULL,
    color public.tag_color NOT NULL,
    kind public.pipeline_stage_kind NOT NULL,
    "position" integer NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT pipeline_stage_entry_first_chk CHECK (((kind <> 'ENTRY'::public.pipeline_stage_kind) OR ("position" = 0)))
);

--
-- Name: tag; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tag (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    account_id text NOT NULL,
    label text NOT NULL,
    color public.tag_color NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."user" (
    id text NOT NULL,
    account_id text NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    password text,
    google_id text,
    status public.user_status DEFAULT 'ACTIVE'::public.user_status NOT NULL,
    email_verified boolean DEFAULT false NOT NULL,
    avatar_url text,
    language text DEFAULT 'pt-BR'::text NOT NULL,
    token_version integer DEFAULT 0 NOT NULL,
    token_expires_at timestamp(3) without time zone,
    refresh_token_hash text,
    refresh_token_expires_at timestamp(3) without time zone,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL,
    deleted_at timestamp(3) without time zone
);

--
-- Name: webhook_delivery; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.webhook_delivery (
    id text NOT NULL,
    device_id text NOT NULL,
    event_seq integer NOT NULL,
    event_type text NOT NULL,
    hook text NOT NULL,
    payload text NOT NULL,
    status public.webhook_delivery_status DEFAULT 'PENDING'::public.webhook_delivery_status NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_status_code integer,
    last_error text,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL
);

--
-- Name: whatsapp_official_account; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_official_account (
    id text NOT NULL,
    account_id text NOT NULL,
    waba_id text NOT NULL,
    token_encrypted text NOT NULL,
    token_expires_at timestamp(3) without time zone,
    token_checked_at timestamp(3) without time zone NOT NULL,
    created_at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(3) without time zone NOT NULL,
    templates_saved integer DEFAULT 0 NOT NULL,
    templates_sync_error text,
    templates_synced_at timestamp(3) without time zone
);

--
-- Name: account account_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT account_pkey PRIMARY KEY (id);

--
-- Name: api_token api_token_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_token
    ADD CONSTRAINT api_token_pkey PRIMARY KEY (id);

--
-- Name: chat chat_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat
    ADD CONSTRAINT chat_pkey PRIMARY KEY (id);

--
-- Name: contact_import contact_import_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_import
    ADD CONSTRAINT contact_import_pkey PRIMARY KEY (id);

--
-- Name: contact_merge contact_merge_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_merge
    ADD CONSTRAINT contact_merge_pkey PRIMARY KEY (id);

--
-- Name: contact contact_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact
    ADD CONSTRAINT contact_pkey PRIMARY KEY (id);

--
-- Name: contact_tag contact_tag_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_tag
    ADD CONSTRAINT contact_tag_pkey PRIMARY KEY (id);

--
-- Name: deal_lost_reason deal_lost_reason_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_lost_reason
    ADD CONSTRAINT deal_lost_reason_pkey PRIMARY KEY (id);

--
-- Name: deal deal_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal
    ADD CONSTRAINT deal_pkey PRIMARY KEY (id);

--
-- Name: deal_tag deal_tag_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_tag
    ADD CONSTRAINT deal_tag_pkey PRIMARY KEY (id);

--
-- Name: device_event device_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_event
    ADD CONSTRAINT device_event_pkey PRIMARY KEY (device_id, seq);

--
-- Name: device_event_stream device_event_stream_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_event_stream
    ADD CONSTRAINT device_event_stream_pkey PRIMARY KEY (device_id);

--
-- Name: device_instagram device_instagram_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_instagram
    ADD CONSTRAINT device_instagram_pkey PRIMARY KEY (device_id);

--
-- Name: device device_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device
    ADD CONSTRAINT device_pkey PRIMARY KEY (id);

--
-- Name: device_webhook device_webhook_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_webhook
    ADD CONSTRAINT device_webhook_pkey PRIMARY KEY (device_id, hook);

--
-- Name: device_whatsapp_official device_whatsapp_official_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_whatsapp_official
    ADD CONSTRAINT device_whatsapp_official_pkey PRIMARY KEY (device_id);

--
-- Name: device_whatsapp device_whatsapp_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_whatsapp
    ADD CONSTRAINT device_whatsapp_pkey PRIMARY KEY (device_id);

--
-- Name: email_campaign email_campaign_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_campaign
    ADD CONSTRAINT email_campaign_pkey PRIMARY KEY (id);

--
-- Name: email_campaign_recipient email_campaign_recipient_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_campaign_recipient
    ADD CONSTRAINT email_campaign_recipient_pkey PRIMARY KEY (id);

--
-- Name: email_suppression email_suppression_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_suppression
    ADD CONSTRAINT email_suppression_pkey PRIMARY KEY (id);

--
-- Name: email_template email_template_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_template
    ADD CONSTRAINT email_template_pkey PRIMARY KEY (id);

--
-- Name: email_verification_pin email_verification_pin_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_pin
    ADD CONSTRAINT email_verification_pin_pkey PRIMARY KEY (id);

--
-- Name: email_webhook_event email_webhook_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_webhook_event
    ADD CONSTRAINT email_webhook_event_pkey PRIMARY KEY (id);

--
-- Name: message message_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message
    ADD CONSTRAINT message_pkey PRIMARY KEY (id);

--
-- Name: message_template message_template_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_template
    ADD CONSTRAINT message_template_pkey PRIMARY KEY (id);

--
-- Name: messaging_identity messaging_identity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messaging_identity
    ADD CONSTRAINT messaging_identity_pkey PRIMARY KEY (id);

--
-- Name: millionsend_connector_auth millionsend_connector_auth_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.millionsend_connector_auth
    ADD CONSTRAINT millionsend_connector_auth_pkey PRIMARY KEY (id);

--
-- Name: password_reset_token password_reset_token_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_token
    ADD CONSTRAINT password_reset_token_pkey PRIMARY KEY (id);

--
-- Name: phone phone_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phone
    ADD CONSTRAINT phone_pkey PRIMARY KEY (id);

--
-- Name: pipeline_group pipeline_group_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline_group
    ADD CONSTRAINT pipeline_group_pkey PRIMARY KEY (id);

--
-- Name: pipeline pipeline_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline
    ADD CONSTRAINT pipeline_pkey PRIMARY KEY (id);

--
-- Name: pipeline_stage pipeline_stage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline_stage
    ADD CONSTRAINT pipeline_stage_pkey PRIMARY KEY (id);

--
-- Name: pipeline_stage pipeline_stage_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline_stage
    ADD CONSTRAINT pipeline_stage_position_key UNIQUE (pipeline_id, "position") DEFERRABLE INITIALLY DEFERRED;

--
-- Name: tag tag_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tag
    ADD CONSTRAINT tag_pkey PRIMARY KEY (id);

--
-- Name: user user_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_pkey PRIMARY KEY (id);

--
-- Name: webhook_delivery webhook_delivery_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_delivery
    ADD CONSTRAINT webhook_delivery_pkey PRIMARY KEY (id);

--
-- Name: whatsapp_official_account whatsapp_official_account_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_official_account
    ADD CONSTRAINT whatsapp_official_account_pkey PRIMARY KEY (id);

--
-- Name: api_token_account_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_token_account_id_idx ON public.api_token USING btree (account_id);

--
-- Name: api_token_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX api_token_token_hash_key ON public.api_token USING btree (token_hash);

--
-- Name: chat_account_id_last_message_at_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_account_id_last_message_at_id_idx ON public.chat USING btree (account_id, last_message_at DESC, id DESC);

--
-- Name: chat_contact_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_contact_id_idx ON public.chat USING btree (contact_id);

--
-- Name: chat_contact_live_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX chat_contact_live_key ON public.chat USING btree (contact_id, device_id) WHERE (deleted_at IS NULL);

--
-- Name: chat_device_id_jid_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX chat_device_id_jid_key ON public.chat USING btree (device_id, jid);

--
-- Name: chat_device_id_last_inbound_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_device_id_last_inbound_at_idx ON public.chat USING btree (device_id, last_inbound_at);

--
-- Name: chat_device_id_last_message_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_device_id_last_message_at_idx ON public.chat USING btree (device_id, last_message_at);

--
-- Name: chat_group_search_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_group_search_idx ON public.chat USING gin (account_id, public.search_fold(name) public.gin_trgm_ops) WHERE is_group;

--
-- Name: chat_groups_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_groups_idx ON public.chat USING btree (account_id, last_message_at DESC, id DESC) WHERE (is_group AND (deleted_at IS NULL));

--
-- Name: chat_id_device_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX chat_id_device_id_account_id_key ON public.chat USING btree (id, device_id, account_id);

--
-- Name: chat_id_device_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX chat_id_device_id_key ON public.chat USING btree (id, device_id);

--
-- Name: chat_unread_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_unread_idx ON public.chat USING btree (account_id, last_message_at DESC, id DESC) WHERE ((unread_count > 0) AND (deleted_at IS NULL));

--
-- Name: chat_waiting_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_waiting_idx ON public.chat USING btree (account_id, last_message_at DESC, id DESC) WHERE ((waiting_since IS NOT NULL) AND (deleted_at IS NULL));

--
-- Name: contact_account_id_created_at_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_account_id_created_at_id_idx ON public.contact USING btree (account_id, created_at DESC, id DESC);

--
-- Name: contact_avatar_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_avatar_due_idx ON public.contact USING btree (avatar_checked_at NULLS FIRST, id) WHERE (deleted_at IS NULL);

--
-- Name: contact_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX contact_email_key ON public.contact USING btree (account_id, email) WHERE ((email IS NOT NULL) AND (deleted_at IS NULL));

--
-- Name: contact_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX contact_id_account_id_key ON public.contact USING btree (id, account_id);

--
-- Name: contact_import_account_id_created_at_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_import_account_id_created_at_id_idx ON public.contact_import USING btree (account_id, created_at DESC, id DESC);

--
-- Name: contact_import_one_processing_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX contact_import_one_processing_uq ON public.contact_import USING btree (account_id) WHERE (status = 'PROCESSING'::public.contact_import_status);

--
-- Name: contact_import_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_import_status_idx ON public.contact_import USING btree (status);

--
-- Name: contact_merge_account_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_merge_account_id_created_at_idx ON public.contact_merge USING btree (account_id, created_at);

--
-- Name: contact_merge_into_contact_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_merge_into_contact_id_idx ON public.contact_merge USING btree (into_contact_id);

--
-- Name: contact_phone_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX contact_phone_id_key ON public.contact USING btree (phone_id);

--
-- Name: contact_search_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_search_idx ON public.contact USING gin (account_id, public.contact_search_text(name, email) public.gin_trgm_ops);

--
-- Name: contact_tag_contact_id_tag_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX contact_tag_contact_id_tag_id_key ON public.contact_tag USING btree (contact_id, tag_id);

--
-- Name: contact_tag_tag_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_tag_tag_id_idx ON public.contact_tag USING btree (tag_id);

--
-- Name: deal_contact_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX deal_contact_id_idx ON public.deal USING btree (contact_id);

--
-- Name: deal_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX deal_id_account_id_key ON public.deal USING btree (id, account_id);

--
-- Name: deal_lost_reason_account_id_label_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX deal_lost_reason_account_id_label_idx ON public.deal_lost_reason USING btree (account_id, label);

--
-- Name: deal_lost_reason_label_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX deal_lost_reason_label_key ON public.deal_lost_reason USING btree (account_id, lower((label)::text)) WHERE (deleted_at IS NULL);

--
-- Name: deal_pipeline_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX deal_pipeline_id_status_idx ON public.deal USING btree (pipeline_id, status);

--
-- Name: deal_reopen_stage_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX deal_reopen_stage_id_idx ON public.deal USING btree (reopen_stage_id);

--
-- Name: deal_stage_id_position_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX deal_stage_id_position_key ON public.deal USING btree (stage_id, "position");

--
-- Name: deal_stage_id_stage_entered_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX deal_stage_id_stage_entered_at_idx ON public.deal USING btree (stage_id, stage_entered_at);

--
-- Name: deal_tag_deal_id_tag_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX deal_tag_deal_id_tag_id_key ON public.deal_tag USING btree (deal_id, tag_id);

--
-- Name: deal_tag_tag_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX deal_tag_tag_id_idx ON public.deal_tag USING btree (tag_id);

--
-- Name: device_account_id_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_account_id_name_key ON public.device USING btree (account_id, name);

--
-- Name: device_event_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX device_event_created_at_idx ON public.device_event USING btree (created_at);

--
-- Name: device_id_type_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_id_type_account_id_key ON public.device USING btree (id, type, account_id);

--
-- Name: device_id_type_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_id_type_key ON public.device USING btree (id, type);

--
-- Name: device_instagram_device_id_type_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_instagram_device_id_type_account_id_key ON public.device_instagram USING btree (device_id, type, account_id);

--
-- Name: device_instagram_instagram_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_instagram_instagram_id_key ON public.device_instagram USING btree (instagram_id);

--
-- Name: device_whatsapp_device_id_type_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_whatsapp_device_id_type_key ON public.device_whatsapp USING btree (device_id, type);

--
-- Name: device_whatsapp_official_device_id_type_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_whatsapp_official_device_id_type_account_id_key ON public.device_whatsapp_official USING btree (device_id, type, account_id);

--
-- Name: device_whatsapp_official_official_account_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX device_whatsapp_official_official_account_id_idx ON public.device_whatsapp_official USING btree (official_account_id);

--
-- Name: device_whatsapp_official_phone_number_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_whatsapp_official_phone_number_id_key ON public.device_whatsapp_official USING btree (phone_number_id);

--
-- Name: device_whatsapp_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX device_whatsapp_status_idx ON public.device_whatsapp USING btree (status);

--
-- Name: device_whatsapp_wa_jid_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX device_whatsapp_wa_jid_key ON public.device_whatsapp USING btree (wa_jid);

--
-- Name: email_campaign_account_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_campaign_account_id_created_at_idx ON public.email_campaign USING btree (account_id, created_at DESC);

--
-- Name: email_campaign_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email_campaign_id_account_id_key ON public.email_campaign USING btree (id, account_id);

--
-- Name: email_campaign_recipient_account_id_provider_email_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email_campaign_recipient_account_id_provider_email_id_key ON public.email_campaign_recipient USING btree (account_id, provider_email_id);

--
-- Name: email_campaign_recipient_account_id_sent_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_campaign_recipient_account_id_sent_at_idx ON public.email_campaign_recipient USING btree (account_id, sent_at);

--
-- Name: email_campaign_recipient_campaign_id_contact_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email_campaign_recipient_campaign_id_contact_id_key ON public.email_campaign_recipient USING btree (campaign_id, contact_id);

--
-- Name: email_campaign_recipient_campaign_id_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_campaign_recipient_campaign_id_id_idx ON public.email_campaign_recipient USING btree (campaign_id, id);

--
-- Name: email_campaign_recipient_contact_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_campaign_recipient_contact_id_idx ON public.email_campaign_recipient USING btree (contact_id);

--
-- Name: email_campaign_recipient_status_campaign_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_campaign_recipient_status_campaign_id_idx ON public.email_campaign_recipient USING btree (status, campaign_id);

--
-- Name: email_campaign_scheduled_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_campaign_scheduled_idx ON public.email_campaign USING btree (scheduled_at) WHERE (status = 'SCHEDULED'::public.email_campaign_status);

--
-- Name: email_campaign_template_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_campaign_template_id_idx ON public.email_campaign USING btree (template_id);

--
-- Name: email_suppression_account_id_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email_suppression_account_id_email_key ON public.email_suppression USING btree (account_id, email);

--
-- Name: email_template_account_id_updated_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_template_account_id_updated_at_idx ON public.email_template USING btree (account_id, updated_at DESC);

--
-- Name: email_template_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email_template_id_account_id_key ON public.email_template USING btree (id, account_id);

--
-- Name: email_verification_pin_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verification_pin_user_id_idx ON public.email_verification_pin USING btree (user_id);

--
-- Name: email_webhook_event_account_id_webhook_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email_webhook_event_account_id_webhook_id_key ON public.email_webhook_event USING btree (account_id, webhook_id);

--
-- Name: email_webhook_event_received_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_webhook_event_received_at_idx ON public.email_webhook_event USING btree (received_at);

--
-- Name: message_chat_id_occurred_at_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_chat_id_occurred_at_id_idx ON public.message USING btree (chat_id, occurred_at, id);

--
-- Name: message_chat_id_wa_message_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX message_chat_id_wa_message_id_key ON public.message USING btree (chat_id, wa_message_id);

--
-- Name: message_device_id_idempotency_key_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX message_device_id_idempotency_key_key ON public.message USING btree (device_id, idempotency_key);

--
-- Name: message_device_id_occurred_at_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_device_id_occurred_at_id_idx ON public.message USING btree (device_id, occurred_at, id);

--
-- Name: message_device_id_wa_message_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_device_id_wa_message_id_idx ON public.message USING btree (device_id, wa_message_id);

--
-- Name: message_first_contact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_first_contact_idx ON public.message USING btree (device_id, created_at) WHERE is_first_contact;

--
-- Name: message_media_gone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_media_gone_idx ON public.message USING btree (id) WHERE ((deleted_at IS NOT NULL) AND (media_key IS NOT NULL));

--
-- Name: message_media_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_media_key_idx ON public.message USING btree (media_key) WHERE (media_key IS NOT NULL);

--
-- Name: message_media_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_media_pending_idx ON public.message USING btree (media_next_at) WHERE (media_status = 'PENDING'::public.media_status);

--
-- Name: message_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_open_idx ON public.message USING btree (device_id, chat_id, created_at, id) WHERE (status = ANY (ARRAY['PENDING'::public.message_status, 'SENDING'::public.message_status]));

--
-- Name: message_post_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_post_idx ON public.message USING btree (device_id, occurred_at, id) WHERE (content_type = ANY (ARRAY['comment'::public.message_content_type, 'mention'::public.message_content_type]));

--
-- Name: message_raw_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_raw_created_at_idx ON public.message USING btree (created_at) WHERE (raw IS NOT NULL);

--
-- Name: message_reaction_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_reaction_idx ON public.message USING btree (chat_id, target_wa_message_id) WHERE (content_type = 'reaction'::public.message_content_type);

--
-- Name: message_search_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_search_idx ON public.message USING gin (account_id, to_tsvector('simple'::regconfig, public.message_search_text(content)));

--
-- Name: message_template_official_account_id_meta_template_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX message_template_official_account_id_meta_template_id_key ON public.message_template USING btree (official_account_id, meta_template_id);

--
-- Name: message_template_official_account_id_name_language_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_template_official_account_id_name_language_idx ON public.message_template USING btree (official_account_id, name, language);

--
-- Name: message_template_sends_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_template_sends_idx ON public.message USING btree (account_id, created_at) INCLUDE (template_id, device_id, status) WHERE (template_id IS NOT NULL);

--
-- Name: messaging_identity_account_id_channel_identifier_type_scope_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messaging_identity_account_id_channel_identifier_type_scope_key ON public.messaging_identity USING btree (account_id, channel, identifier_type, scope, external_id);

--
-- Name: messaging_identity_contact_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messaging_identity_contact_id_idx ON public.messaging_identity USING btree (contact_id);

--
-- Name: messaging_identity_search_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messaging_identity_search_idx ON public.messaging_identity USING gin (account_id, external_id public.gin_trgm_ops) WHERE (identifier_type = ANY (ARRAY['PHONE'::public.messaging_identifier_type, 'IG_USERNAME'::public.messaging_identifier_type]));

--
-- Name: millionsend_connector_auth_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX millionsend_connector_auth_account_id_key ON public.millionsend_connector_auth USING btree (account_id);

--
-- Name: password_reset_token_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX password_reset_token_token_hash_key ON public.password_reset_token USING btree (token_hash);

--
-- Name: password_reset_token_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX password_reset_token_user_id_idx ON public.password_reset_token USING btree (user_id);

--
-- Name: phone_account_id_owner_type_e164_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX phone_account_id_owner_type_e164_key ON public.phone USING btree (account_id, owner_type, e164);

--
-- Name: phone_search_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX phone_search_idx ON public.phone USING gin (e164 public.gin_trgm_ops);

--
-- Name: pipeline_group_account_id_position_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pipeline_group_account_id_position_idx ON public.pipeline_group USING btree (account_id, "position");

--
-- Name: pipeline_group_default_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pipeline_group_default_key ON public.pipeline_group USING btree (account_id) WHERE is_default;

--
-- Name: pipeline_group_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pipeline_group_id_account_id_key ON public.pipeline_group USING btree (id, account_id);

--
-- Name: pipeline_group_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pipeline_group_id_idx ON public.pipeline USING btree (group_id);

--
-- Name: pipeline_group_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pipeline_group_name_key ON public.pipeline_group USING btree (account_id, lower(name));

--
-- Name: pipeline_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pipeline_id_account_id_key ON public.pipeline USING btree (id, account_id);

--
-- Name: pipeline_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pipeline_name_key ON public.pipeline USING btree (account_id, lower(name));

--
-- Name: pipeline_stage_entry_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pipeline_stage_entry_key ON public.pipeline_stage USING btree (pipeline_id) WHERE (kind = 'ENTRY'::public.pipeline_stage_kind);

--
-- Name: pipeline_stage_exit_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pipeline_stage_exit_key ON public.pipeline_stage USING btree (pipeline_id) WHERE (kind = 'EXIT'::public.pipeline_stage_kind);

--
-- Name: pipeline_stage_id_pipeline_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pipeline_stage_id_pipeline_id_account_id_key ON public.pipeline_stage USING btree (id, pipeline_id, account_id);

--
-- Name: tag_account_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tag_account_id_idx ON public.tag USING btree (account_id);

--
-- Name: tag_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tag_id_account_id_key ON public.tag USING btree (id, account_id);

--
-- Name: tag_label_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tag_label_key ON public.tag USING btree (account_id, lower(label));

--
-- Name: user_account_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_account_id_idx ON public."user" USING btree (account_id);

--
-- Name: user_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_email_key ON public."user" USING btree (email);

--
-- Name: user_google_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_google_id_key ON public."user" USING btree (google_id);

--
-- Name: user_refresh_token_hash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_refresh_token_hash_key ON public."user" USING btree (refresh_token_hash);

--
-- Name: webhook_delivery_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX webhook_delivery_created_at_idx ON public.webhook_delivery USING btree (created_at);

--
-- Name: webhook_delivery_device_id_event_seq_hook_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX webhook_delivery_device_id_event_seq_hook_key ON public.webhook_delivery USING btree (device_id, event_seq, hook);

--
-- Name: webhook_delivery_device_id_status_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX webhook_delivery_device_id_status_created_at_idx ON public.webhook_delivery USING btree (device_id, status, created_at);

--
-- Name: webhook_delivery_status_device_id_hook_event_seq_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX webhook_delivery_status_device_id_hook_event_seq_idx ON public.webhook_delivery USING btree (status, device_id, hook, event_seq);

--
-- Name: whatsapp_official_account_account_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX whatsapp_official_account_account_id_idx ON public.whatsapp_official_account USING btree (account_id);

--
-- Name: whatsapp_official_account_id_account_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX whatsapp_official_account_id_account_id_key ON public.whatsapp_official_account USING btree (id, account_id);

--
-- Name: whatsapp_official_account_waba_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX whatsapp_official_account_waba_id_key ON public.whatsapp_official_account USING btree (waba_id);

--
-- Name: chat chat_live; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER chat_live AFTER UPDATE OF unread_count, name, avatar_key, deleted_at, contact_id ON public.chat FOR EACH ROW WHEN (((new.unread_count < old.unread_count) OR (old.name IS DISTINCT FROM new.name) OR (old.avatar_key IS DISTINCT FROM new.avatar_key) OR ((old.deleted_at IS NULL) <> (new.deleted_at IS NULL)) OR (old.contact_id IS DISTINCT FROM new.contact_id))) EXECUTE FUNCTION public.chat_live();

--
-- Name: chat chat_person_contact; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER chat_person_contact AFTER INSERT OR UPDATE OF contact_id, is_group ON public.chat DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.chat_person_contact();

--
-- Name: contact contact_deals; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER contact_deals AFTER UPDATE OF deleted_at ON public.contact FOR EACH ROW WHEN (((old.deleted_at IS NULL) AND (new.deleted_at IS NOT NULL))) EXECUTE FUNCTION public.contact_deals();

--
-- Name: contact contact_live; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER contact_live AFTER UPDATE OF name, avatar_key ON public.contact FOR EACH ROW WHEN (((old.name IS DISTINCT FROM new.name) OR (old.avatar_key IS DISTINCT FROM new.avatar_key))) EXECUTE FUNCTION public.contact_live();

--
-- Name: deal deal_live_created; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER deal_live_created AFTER INSERT ON public.deal REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.deal_changed_live();

--
-- Name: deal deal_live_deleted; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER deal_live_deleted AFTER DELETE ON public.deal REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.deal_changed_live();

--
-- Name: deal deal_live_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER deal_live_updated AFTER UPDATE ON public.deal REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.deal_changed_live();

--
-- Name: device_instagram device_instagram_live; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER device_instagram_live AFTER UPDATE OF status ON public.device_instagram FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.device_status_live();

--
-- Name: device device_live; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER device_live AFTER INSERT OR DELETE ON public.device FOR EACH ROW EXECUTE FUNCTION public.device_live();

--
-- Name: device device_live_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER device_live_updated AFTER UPDATE OF name, identifier, avatar_key, profile_name, profile_about, profile_requested_at ON public.device FOR EACH ROW WHEN (((old.name IS DISTINCT FROM new.name) OR (old.identifier IS DISTINCT FROM new.identifier) OR (old.avatar_key IS DISTINCT FROM new.avatar_key) OR (old.profile_name IS DISTINCT FROM new.profile_name) OR (old.profile_about IS DISTINCT FROM new.profile_about) OR ((old.profile_requested_at IS NULL) <> (new.profile_requested_at IS NULL)))) EXECUTE FUNCTION public.device_live();

--
-- Name: device_whatsapp device_whatsapp_live; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER device_whatsapp_live AFTER UPDATE OF status ON public.device_whatsapp FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.device_status_live();

--
-- Name: device_whatsapp_official device_whatsapp_official_live; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER device_whatsapp_official_live AFTER UPDATE OF status ON public.device_whatsapp_official FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.device_status_live();

--
-- Name: email_campaign email_campaign_live_created; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER email_campaign_live_created AFTER INSERT ON public.email_campaign REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.email_campaign_changed_live();

--
-- Name: email_campaign email_campaign_live_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER email_campaign_live_updated AFTER UPDATE ON public.email_campaign REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.email_campaign_changed_live();

--
-- Name: email_campaign_recipient email_recipient_live_created; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER email_recipient_live_created AFTER INSERT ON public.email_campaign_recipient REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.email_recipient_changed_live();

--
-- Name: email_campaign_recipient email_recipient_live_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER email_recipient_live_updated AFTER UPDATE ON public.email_campaign_recipient REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.email_recipient_changed_live();

--
-- Name: messaging_identity identity_live; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identity_live AFTER INSERT OR UPDATE OF external_id ON public.messaging_identity FOR EACH ROW WHEN ((new.identifier_type = ANY (ARRAY['PHONE'::public.messaging_identifier_type, 'IG_USERNAME'::public.messaging_identifier_type]))) EXECUTE FUNCTION public.identity_live();

--
-- Name: message message_live_chat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER message_live_chat BEFORE INSERT ON public.message FOR EACH ROW EXECUTE FUNCTION public.message_live_chat();

--
-- Name: message message_live_created; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER message_live_created AFTER INSERT ON public.message FOR EACH ROW EXECUTE FUNCTION public.message_live();

--
-- Name: message message_live_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER message_live_updated AFTER UPDATE OF status, content, content_type, edited_at, deleted_at, media_status ON public.message FOR EACH ROW WHEN (((old.status IS DISTINCT FROM new.status) OR (old.content IS DISTINCT FROM new.content) OR (old.content_type IS DISTINCT FROM new.content_type) OR (old.edited_at IS DISTINCT FROM new.edited_at) OR (old.deleted_at IS DISTINCT FROM new.deleted_at) OR (old.media_status IS DISTINCT FROM new.media_status))) EXECUTE FUNCTION public.message_live();

--
-- Name: message message_sync_chat; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER message_sync_chat AFTER INSERT OR DELETE OR UPDATE OF status, chat_id, read_at, content, error_code, error_reason, deleted_scope, occurred_at ON public.message FOR EACH ROW EXECUTE FUNCTION public.message_sync_chat();

--
-- The foreign keys go in the order the old migrations created them: on a
-- cascade (deleting an account) Postgres follows them in that order, and the
-- triggers of chat and contact count on it.
--

--
-- Name: api_token api_token_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_token
    ADD CONSTRAINT api_token_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: user user_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: password_reset_token password_reset_token_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_token
    ADD CONSTRAINT password_reset_token_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: email_verification_pin email_verification_pin_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_pin
    ADD CONSTRAINT email_verification_pin_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: device device_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device
    ADD CONSTRAINT device_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: device_whatsapp device_whatsapp_device_id_type_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_whatsapp
    ADD CONSTRAINT device_whatsapp_device_id_type_fkey FOREIGN KEY (device_id, type) REFERENCES public.device(id, type) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: device_webhook device_webhook_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_webhook
    ADD CONSTRAINT device_webhook_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.device(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: device_event_stream device_event_stream_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_event_stream
    ADD CONSTRAINT device_event_stream_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.device(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: device_event device_event_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_event
    ADD CONSTRAINT device_event_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.device(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: webhook_delivery webhook_delivery_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_delivery
    ADD CONSTRAINT webhook_delivery_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.device(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: whatsapp_official_account whatsapp_official_account_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_official_account
    ADD CONSTRAINT whatsapp_official_account_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
--

--
-- Name: message_template message_template_official_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_template
    ADD CONSTRAINT message_template_official_account_id_fkey FOREIGN KEY (official_account_id) REFERENCES public.whatsapp_official_account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: chat chat_device_id_type_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat
    ADD CONSTRAINT chat_device_id_type_account_id_fkey FOREIGN KEY (device_id, type, account_id) REFERENCES public.device(id, type, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: message message_chat_id_device_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message
    ADD CONSTRAINT message_chat_id_device_id_account_id_fkey FOREIGN KEY (chat_id, device_id, account_id) REFERENCES public.chat(id, device_id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: device_whatsapp_official device_whatsapp_official_device_id_type_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_whatsapp_official
    ADD CONSTRAINT device_whatsapp_official_device_id_type_account_id_fkey FOREIGN KEY (device_id, type, account_id) REFERENCES public.device(id, type, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: device_whatsapp_official device_whatsapp_official_official_account_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_whatsapp_official
    ADD CONSTRAINT device_whatsapp_official_official_account_id_account_id_fkey FOREIGN KEY (official_account_id, account_id) REFERENCES public.whatsapp_official_account(id, account_id) ON UPDATE CASCADE;

--
-- Name: device_instagram device_instagram_device_id_type_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_instagram
    ADD CONSTRAINT device_instagram_device_id_type_account_id_fkey FOREIGN KEY (device_id, type, account_id) REFERENCES public.device(id, type, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: phone phone_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phone
    ADD CONSTRAINT phone_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: contact contact_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact
    ADD CONSTRAINT contact_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: contact contact_phone_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact
    ADD CONSTRAINT contact_phone_id_fkey FOREIGN KEY (phone_id) REFERENCES public.phone(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: messaging_identity messaging_identity_contact_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messaging_identity
    ADD CONSTRAINT messaging_identity_contact_id_account_id_fkey FOREIGN KEY (contact_id, account_id) REFERENCES public.contact(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: tag tag_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tag
    ADD CONSTRAINT tag_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: contact_tag contact_tag_contact_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_tag
    ADD CONSTRAINT contact_tag_contact_id_account_id_fkey FOREIGN KEY (contact_id, account_id) REFERENCES public.contact(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: contact_tag contact_tag_tag_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_tag
    ADD CONSTRAINT contact_tag_tag_id_account_id_fkey FOREIGN KEY (tag_id, account_id) REFERENCES public.tag(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: chat chat_contact_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat
    ADD CONSTRAINT chat_contact_id_account_id_fkey FOREIGN KEY (contact_id, account_id) REFERENCES public.contact(id, account_id) ON UPDATE CASCADE;

--
-- Name: contact_merge contact_merge_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_merge
    ADD CONSTRAINT contact_merge_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: millionsend_connector_auth millionsend_connector_auth_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.millionsend_connector_auth
    ADD CONSTRAINT millionsend_connector_auth_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: email_template email_template_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_template
    ADD CONSTRAINT email_template_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: email_campaign email_campaign_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_campaign
    ADD CONSTRAINT email_campaign_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: email_campaign email_campaign_template_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_campaign
    ADD CONSTRAINT email_campaign_template_id_account_id_fkey FOREIGN KEY (template_id, account_id) REFERENCES public.email_template(id, account_id) ON UPDATE CASCADE;

--
-- Name: email_campaign_recipient email_campaign_recipient_campaign_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_campaign_recipient
    ADD CONSTRAINT email_campaign_recipient_campaign_id_account_id_fkey FOREIGN KEY (campaign_id, account_id) REFERENCES public.email_campaign(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: email_campaign_recipient email_campaign_recipient_contact_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_campaign_recipient
    ADD CONSTRAINT email_campaign_recipient_contact_id_account_id_fkey FOREIGN KEY (contact_id, account_id) REFERENCES public.contact(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: email_suppression email_suppression_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_suppression
    ADD CONSTRAINT email_suppression_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: email_webhook_event email_webhook_event_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_webhook_event
    ADD CONSTRAINT email_webhook_event_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: pipeline_group pipeline_group_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline_group
    ADD CONSTRAINT pipeline_group_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: pipeline pipeline_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline
    ADD CONSTRAINT pipeline_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: pipeline pipeline_group_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline
    ADD CONSTRAINT pipeline_group_id_account_id_fkey FOREIGN KEY (group_id, account_id) REFERENCES public.pipeline_group(id, account_id) ON UPDATE CASCADE;

--
-- Name: pipeline_stage pipeline_stage_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline_stage
    ADD CONSTRAINT pipeline_stage_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: pipeline_stage pipeline_stage_pipeline_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pipeline_stage
    ADD CONSTRAINT pipeline_stage_pipeline_id_account_id_fkey FOREIGN KEY (pipeline_id, account_id) REFERENCES public.pipeline(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: deal deal_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal
    ADD CONSTRAINT deal_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: deal deal_pipeline_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal
    ADD CONSTRAINT deal_pipeline_id_account_id_fkey FOREIGN KEY (pipeline_id, account_id) REFERENCES public.pipeline(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: deal deal_stage_id_pipeline_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal
    ADD CONSTRAINT deal_stage_id_pipeline_id_account_id_fkey FOREIGN KEY (stage_id, pipeline_id, account_id) REFERENCES public.pipeline_stage(id, pipeline_id, account_id) ON UPDATE CASCADE;

--
-- Name: deal deal_reopen_stage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal
    ADD CONSTRAINT deal_reopen_stage_id_fkey FOREIGN KEY (reopen_stage_id) REFERENCES public.pipeline_stage(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: deal deal_contact_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal
    ADD CONSTRAINT deal_contact_id_account_id_fkey FOREIGN KEY (contact_id, account_id) REFERENCES public.contact(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: deal_tag deal_tag_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_tag
    ADD CONSTRAINT deal_tag_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: deal_tag deal_tag_deal_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_tag
    ADD CONSTRAINT deal_tag_deal_id_account_id_fkey FOREIGN KEY (deal_id, account_id) REFERENCES public.deal(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: deal_tag deal_tag_tag_id_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_tag
    ADD CONSTRAINT deal_tag_tag_id_account_id_fkey FOREIGN KEY (tag_id, account_id) REFERENCES public.tag(id, account_id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: deal_lost_reason deal_lost_reason_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deal_lost_reason
    ADD CONSTRAINT deal_lost_reason_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: contact_import contact_import_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_import
    ADD CONSTRAINT contact_import_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON UPDATE CASCADE ON DELETE CASCADE;

