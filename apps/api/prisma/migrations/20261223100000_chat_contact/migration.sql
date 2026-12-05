-- Every person chat points to its contact (contacts, Etapa 4a). The chat keeps
-- its identity columns, and they still say how a channel finds it: this adds
-- `contact_id`, the audit of the merges, and the rule that resolves a contact
-- (`resolve_chat_contact`). Only DDL, in a short transaction: the chats that
-- already exist are linked by the API's loop `contact-links`
-- (`linkPendingChatsInternal`), one chat per transaction, again and again until
-- none is left. The ADD COLUMN and the index builds hold ACCESS EXCLUSIVE on
-- `chat` until the commit (seconds: the builds read the table once). The lock
-- waits at most 10 s (`lock_timeout`): a deploy behind a long transaction fails
-- and is retried, instead of queueing every access to the chats behind it.
--
-- Deploy order: the API (this migration, and the loop starts linking), then the
-- connector. A connector of the previous version still runs on this schema and
-- writes chats with no contact; the loop links them too, so nothing has to be
-- run by hand after either deploy.
--
-- Before deploying: a backup of the database (`infra/` runbook). Linking is not
-- reversible: two contacts that a channel shows to be one person merge (the
-- other one is soft-deleted with `merged_into_id`, and `contact_merge` records
-- what moved), and two chats of one device that end on one contact become one
-- (the messages of the other move, and that chat is deleted), as `mergePhoneChat`
-- already does.
--
-- Rollback: deploy the previous connector first (this one calls the functions
-- the rollback drops), then the previous API (which stops the loop). Then
-- `ALTER TABLE "chat" DROP COLUMN "contact_id"` (it takes the FK, the indexes
-- and the CHECK), `DROP TABLE "contact_merge"`, `DROP FUNCTION` link_chat_contact,
-- resolve_chat_contact, merge_contacts, merge_person_chats, kept_chat,
-- chat_person_key and phone_calling_code (in that order), and delete the
-- contacts of `source = 'CHANNEL'` with their identities and their phone rows.
-- The VALIDATE of the FK and of the CHECK runs after the COMMIT, outside the
-- transaction: if it fails, the migration is marked failed with the DDL in
-- place; fix the rows and run the two VALIDATE again. The contacts merged into another stay deleted, and the chats that
-- became one stay one: only the backup brings them back.
--
-- Prisma does not run a migration in one transaction by itself.
BEGIN;
SET LOCAL lock_timeout = '10s';

-- AlterTable
ALTER TABLE "chat" ADD COLUMN     "contact_id" TEXT;

-- CreateTable
CREATE TABLE "contact_merge" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "from_contact_id" TEXT NOT NULL,
    "into_contact_id" TEXT NOT NULL,
    "identity_ids" TEXT[],
    "chat_ids" TEXT[],
    "merged_chat_ids" TEXT[],
    "trigger_chat_id" TEXT,
    "channel" "messaging_channel",
    "email_dropped" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_merge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chat_contact_id_device_id_key" ON "chat"("contact_id", "device_id");

-- CreateIndex
CREATE INDEX "contact_merge_account_id_created_at_idx" ON "contact_merge"("account_id", "created_at");

-- CreateIndex
CREATE INDEX "contact_merge_into_contact_id_idx" ON "contact_merge"("into_contact_id");

-- AddForeignKey (validated after the commit, without blocking the writes)
ALTER TABLE "chat" ADD CONSTRAINT "chat_contact_id_account_id_fkey" FOREIGN KEY ("contact_id", "account_id") REFERENCES "contact"("id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "contact_merge" ADD CONSTRAINT "contact_merge_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================
-- What Prisma cannot express. No later diff recreates any of it.
-- ============================================================

-- A group is nobody's: never a contact. (That a person chat always has one is
-- 4c's CHECK, once no connector writes a chat without it.)
ALTER TABLE "chat" ADD CONSTRAINT "chat_contact_chk" CHECK (NOT "is_group" OR "contact_id" IS NULL) NOT VALID;

-- Whether a chat has an identifier its channel's rule can resolve (as
-- `link_chat_contact` reads them): a LID or phone digits (WhatsApp), a BSUID or
-- phone digits (official), an IGSID or a username (Instagram). A broadcast or
-- newsletter JID with no phone has none.
CREATE FUNCTION chat_person_key(
  p_type device_type, p_jid text, p_phone text, p_bsuid text, p_igsid text, p_username text
)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT CASE p_type
    WHEN 'WHATSAPP' THEN
      COALESCE(p_jid LIKE '%@lid' AND btrim(split_part(p_jid, '@', 1)) <> '', false)
      OR regexp_replace(COALESCE(p_phone,
        CASE WHEN p_jid LIKE '%@s.whatsapp.net' THEN split_part(p_jid, '@', 1) END, ''),
        '\D', '', 'g') <> ''
    WHEN 'WHATSAPP_OFFICIAL' THEN
      btrim(COALESCE(p_bsuid, '')) <> ''
      OR regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g') <> ''
    WHEN 'INSTAGRAM' THEN
      btrim(COALESCE(p_igsid, '')) <> '' OR btrim(COALESCE(p_username, '')) <> ''
    ELSE false
  END;
$$;

-- The person chats that still have no contact and can have one, oldest first,
-- for the loop that links them (`contact-links`). A chat with no identifier is
-- not in it, so no round reads it again.
CREATE INDEX "chat_contact_pending_idx" ON "chat" ("created_at", "id")
  WHERE "contact_id" IS NULL AND NOT "is_group"
    AND chat_person_key("type", "jid", "phone", "bsuid", "igsid", "username");

-- The country calling code a phone in digits starts with, as libphonenumber-js
-- reads it (its metadata: `country_calling_codes` and `nonGeographic`; a spec
-- compares the two lists). The codes are prefix-free, so at most one matches.
CREATE FUNCTION phone_calling_code(digits text)
RETURNS text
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

-- Of two chats of one device that are one person, the one that stays: the one
-- with the channel's own key (a LID, a BSUID, an IGSID), so the next message
-- finds it; else `prefer` (the chat being written); else the older.
CREATE FUNCTION kept_chat(a text, b text, prefer text)
RETURNS text
LANGUAGE sql STABLE
SET search_path FROM CURRENT
AS $$
  SELECT id FROM chat WHERE id IN (a, b)
  ORDER BY (COALESCE(jid LIKE '%@lid', false) OR bsuid IS NOT NULL OR igsid IS NOT NULL) DESC,
    (id = prefer) DESC, created_at, id
  LIMIT 1;
$$;

-- Two chats of one device are one person: `p_from` joins `p_into` and goes
-- away. Both are locked by the caller. It does what the chat merges of the
-- writers do (`mergeChat` of whatsapp-official and instagram,
-- `mergeChatActivity`; the connector's `mergeChats` calls this): change them
-- together. The chat that stays takes the keys it lacks once the other is gone
-- (they are unique per device): the LID over a phone JID, the phone, the BSUID,
-- the IGSID, the username.
CREATE FUNCTION merge_person_chats(p_from text, p_into text)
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
  -- One that is in both stays in the old chat, and goes away with it.
  UPDATE message m SET chat_id = p_into, updated_at = now()
  WHERE m.chat_id = p_from AND NOT EXISTS (
    SELECT 1 FROM message o
    WHERE o.chat_id = p_into AND o.wa_message_id = m.wa_message_id);
  -- An answer to one of those keeps pointing at the copy that stays.
  UPDATE message r SET reply_to_message_id = kept.id
  FROM message dropped
  JOIN message kept ON kept.chat_id = p_into AND kept.wa_message_id = dropped.wa_message_id
  WHERE dropped.chat_id = p_from AND r.chat_id = p_into AND r.reply_to_message_id = dropped.id;

  -- GREATEST ignores the nulls. The wait is read once the messages moved.
  UPDATE chat c SET
    name = COALESCE(c.name, old.name),
    last_message_at = GREATEST(c.last_message_at, old.last_message_at),
    last_inbound_at = GREATEST(c.last_inbound_at, old.last_inbound_at),
    close_window_at = GREATEST(c.close_window_at, old.close_window_at),
    -- A live chat that merges in keeps the one that stays live.
    deleted_at = CASE WHEN old.deleted_at IS NULL THEN NULL ELSE c.deleted_at END,
    answered_at = GREATEST(c.answered_at, old.answered_at),
    has_post_messages = c.has_post_messages OR old.has_post_messages,
    -- As `firstWaitingAfter` (connector) and `chat-activity.ts` (API).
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
    -- What was announced, reserved or dismissed in either still is.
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

-- A channel showed that two contacts are one person: `p_from` joins `p_into`,
-- which the caller locked with it (in the order of their ids). The one that
-- stays takes the identities, the tags, the chats and what it lacks (e-mail,
-- phone, photo); a name a person gave (USER) wins over a channel's. The other
-- one is deleted and says where it went (`merged_into_id`), and drops its phone
-- row unless the one that stays took it, and its photo. A device with a chat of
-- each keeps one (`kept_chat`; `p_trigger_chat` is the chat being written).
-- `contact_merge` records what moved, with ids only, and whether an e-mail was
-- dropped (two that differ: the one that stays keeps its own).
CREATE FUNCTION merge_contacts(p_from text, p_into text, p_trigger_chat text)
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
  is_live boolean;
  email_kept text;
BEGIN
  SELECT * INTO gone FROM contact WHERE id = p_from;
  SELECT * INTO kept FROM contact WHERE id = p_into;
  -- `phone_id` is no composite FK: the account is checked here.
  IF gone.account_id IS DISTINCT FROM kept.account_id THEN
    RAISE EXCEPTION 'merge_contacts: the contacts are of two accounts';
  END IF;
  -- Whoever locks several chats takes them in the order of their ids.
  PERFORM 1 FROM chat WHERE contact_id IN (p_from, p_into) ORDER BY id FOR UPDATE;
  FOR twin IN
    SELECT f.id AS a, i.id AS b FROM chat f
    JOIN chat i ON i.device_id = f.device_id AND i.contact_id = p_into
    WHERE f.contact_id = p_from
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

  -- First the one that leaves: its e-mail and its phone are free once it is
  -- deleted (`contact_email_key` is of the live ones; `phone_id` is unique).
  UPDATE contact SET
    merged_into_id = p_into,
    deleted_at = COALESCE(deleted_at, now()),
    phone_id = NULL,
    avatar_key = NULL,
    avatar_checked_at = NULL,
    updated_at = now()
  WHERE id = p_from;
  -- One of the two was live: the one that stays is. Its e-mail is the first of
  -- the two that no other live contact has.
  is_live := kept.deleted_at IS NULL OR gone.deleted_at IS NULL;
  SELECT e INTO email_kept
  FROM unnest(ARRAY[kept.email, gone.email]) WITH ORDINALITY AS u(e, n)
  WHERE e IS NOT NULL AND (NOT is_live OR NOT EXISTS (
    SELECT 1 FROM contact o
    WHERE o.account_id = kept.account_id AND o.email = u.e AND o.deleted_at IS NULL
      AND o.id <> p_into))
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
    deleted_at = CASE WHEN is_live THEN NULL ELSE c.deleted_at END,
    updated_at = now()
  WHERE c.id = p_into;
  -- A number nobody has any more is not kept.
  DELETE FROM phone p
  WHERE p.id = gone.phone_id AND NOT EXISTS (SELECT 1 FROM contact WHERE phone_id = p.id);

  INSERT INTO contact_merge (account_id, from_contact_id, into_contact_id, identity_ids,
    chat_ids, merged_chat_ids, trigger_chat_id, channel, email_dropped)
  SELECT kept.account_id, p_from, p_into, moved_identities, moved_chats, merged_chats,
    p_trigger_chat,
    CASE c.type
      WHEN 'WHATSAPP' THEN 'WHATSAPP_WEB'::messaging_channel
      WHEN 'WHATSAPP_OFFICIAL' THEN 'WHATSAPP_CLOUD'::messaging_channel
      WHEN 'INSTAGRAM' THEN 'INSTAGRAM'::messaging_channel
    END,
    -- That an e-mail was lost, never which.
    (kept.email IS NOT NULL AND kept.email IS DISTINCT FROM email_kept)
      OR (gone.email IS NOT NULL AND gone.email IS DISTINCT FROM email_kept)
  FROM (SELECT 1) AS one LEFT JOIN chat c ON c.id = p_trigger_chat;
END;
$$;

-- The contact of a person chat, from the identifiers its channel gave: found,
-- created, or merged. Each channel has one identifier of its own that a
-- contact has only one of per scope (strong: the LID, the BSUID of an official
-- account, the IGSID of an Instagram device) and one that can change hands
-- (weak: the phone, the username). The strong one is the person; a weak one
-- that shows up with another strong one of the same kind moved to somebody
-- else (a recycled number, a username taken over), and moves to this contact
-- instead of merging the two. A username never joins a contact that has
-- another IGSID, on any Instagram device. A phone with no identity yet links
-- to the contact that already has it in `phone` (an imported one, pattern K).
-- Arguments of another channel are ignored.
--
-- Locks: the writer of the chat locked it before calling. Then this takes the
-- advisory locks of the identity keys and the phone (sorted), the contacts (by
-- id) and their chats (by id). So the writer's chat comes before the others
-- whatever its id: a concurrent merge that needs it can deadlock, and every
-- writer retries a deadlock (the connector's `inTx`, the API's
-- `inTransaction`).
--
-- The chat ends up with the contact; another chat of its device with that
-- contact and this one become one (`kept_chat`: the one that stays may be the
-- other, so the caller goes on with the chat this returns). A deleted contact
-- found here comes back when `p_revive` (the person wrote, or we wrote to
-- them), dropping its e-mail if a live contact took it meanwhile; never a
-- merged one (identities never point to one). `p_previous_bsuid`: Meta's
-- notice that the person's BSUID changed, whose identity becomes the new one
-- (or whose contact joins the new one's). Returns the contact (null when there
-- is nothing to resolve) and the chat that stays; no row for a group or a chat
-- that is gone.
CREATE FUNCTION resolve_chat_contact(
  p_chat_id text,
  p_lid text,
  p_phone text,
  p_bsuid text,
  p_igsid text,
  p_username text,
  p_display_name text,
  p_previous_bsuid text DEFAULT NULL,
  p_revive boolean DEFAULT true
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
  -- The contact name's limit (MAX_CONTACT_NAME), without control characters.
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
BEGIN
  SELECT id, account_id, device_id, type, is_group INTO chat_row
  FROM chat WHERE id = p_chat_id FOR UPDATE;
  IF NOT FOUND OR chat_row.is_group THEN
    RETURN;
  END IF;

  CASE chat_row.type
    WHEN 'WHATSAPP' THEN
      ch := 'WHATSAPP_WEB'; strong_type := 'LID'; weak_type := 'PHONE';
      strong_value := NULLIF(btrim(p_lid), ''); weak_value := digits;
    WHEN 'WHATSAPP_OFFICIAL' THEN
      ch := 'WHATSAPP_CLOUD'; strong_type := 'BSUID'; weak_type := 'PHONE';
      strong_value := NULLIF(btrim(p_bsuid), ''); weak_value := digits;
      -- Meta gives a BSUID per business: the official account of the device.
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
      -- An IGSID only means something for that Instagram account.
      strong_scope := chat_row.device_id;
    ELSE
      RETURN QUERY SELECT NULL::text, p_chat_id;
      RETURN;
  END CASE;
  IF strong_value IS NULL AND weak_value IS NULL THEN
    RETURN QUERY SELECT NULL::text, p_chat_id;
    RETURN;
  END IF;
  IF weak_type = 'PHONE' AND digits IS NOT NULL THEN
    calling_code := phone_calling_code(digits);
    IF length(digits) NOT BETWEEN 8 AND 15 OR length(digits) - length(calling_code) < 4 THEN
      calling_code := NULL;
    END IF;
  END IF;

  -- Two messages of a new person at once must not create two contacts.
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
    -- Still there: the new BSUID wrote before the notice, as another contact.
    SELECT contact_id INTO previous_contact FROM messaging_identity
    WHERE account_id = chat_row.account_id AND channel = ch AND identifier_type = 'BSUID'
      AND scope = strong_scope AND external_id = p_previous_bsuid;
  END IF;

  SELECT contact_id INTO strong_contact FROM messaging_identity
  WHERE account_id = chat_row.account_id AND channel = ch AND identifier_type = strong_type
    AND scope = strong_scope AND external_id = strong_value;
  SELECT contact_id INTO weak_contact FROM messaging_identity
  WHERE account_id = chat_row.account_id AND channel = ch AND identifier_type = weak_type
    AND scope = '' AND external_id = weak_value;
  IF weak_contact IS NULL AND calling_code IS NOT NULL THEN
    SELECT c.id INTO weak_contact
    FROM phone p JOIN contact c ON c.phone_id = p.id
    WHERE p.account_id = chat_row.account_id AND p.owner_type = 'CONTACT'
      AND p.e164 = '+' || digits AND c.merged_into_id IS NULL;
  END IF;
  -- The weak one moved: its contact is somebody with another strong one of
  -- this kind (in this scope; for a username, on any Instagram device), and
  -- not with this one.
  IF weak_contact IS DISTINCT FROM strong_contact AND strong_value IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM messaging_identity
      WHERE contact_id = weak_contact AND channel = ch AND identifier_type = strong_type
        AND (scope = strong_scope OR weak_type = 'IG_USERNAME') AND external_id <> strong_value)
    AND NOT EXISTS (
      SELECT 1 FROM messaging_identity
      WHERE contact_id = weak_contact AND channel = ch AND identifier_type = strong_type
        AND scope = strong_scope AND external_id = strong_value)
  THEN
    weak_contact := NULL;
  END IF;

  candidates := ARRAY(
    SELECT id FROM contact
    WHERE id IN (strong_contact, weak_contact, previous_contact)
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
      name = CASE WHEN c.name_source = 'CHANNEL'
        THEN COALESCE(display, NULLIF(c.name, ''), stand_in, '') ELSE c.name END,
      deleted_at = CASE WHEN p_revive THEN NULL ELSE c.deleted_at END,
      -- Coming back, it gives up an e-mail that a live contact took meanwhile.
      email = CASE
        WHEN p_revive AND c.deleted_at IS NOT NULL AND EXISTS (
          SELECT 1 FROM contact o
          WHERE o.account_id = c.account_id AND o.email = c.email
            AND o.deleted_at IS NULL AND o.id <> c.id)
        THEN NULL ELSE c.email END,
      updated_at = now()
    WHERE c.id = survivor
      AND ((p_revive AND c.deleted_at IS NOT NULL)
        OR (c.name_source = 'CHANNEL'
          AND c.name IS DISTINCT FROM COALESCE(display, NULLIF(c.name, ''), stand_in, '')));
  END IF;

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

  -- The contact's phone, when it has none and nobody else holds that number.
  IF calling_code IS NOT NULL AND (SELECT phone_id FROM contact WHERE id = survivor) IS NULL THEN
    INSERT INTO phone (account_id, country_code, national_number, e164, owner_type)
    VALUES (chat_row.account_id, calling_code, substr(digits, length(calling_code) + 1), '+' || digits, 'CONTACT')
    ON CONFLICT (account_id, owner_type, e164) DO NOTHING;
    SELECT p.id, c.id AS holder INTO phone_row
    FROM phone p LEFT JOIN contact c ON c.phone_id = p.id
    WHERE p.account_id = chat_row.account_id AND p.owner_type = 'CONTACT' AND p.e164 = '+' || digits;
    IF phone_row.holder IS NULL THEN
      UPDATE contact SET phone_id = phone_row.id, updated_at = now() WHERE id = survivor;
    END IF;
  END IF;

  -- One chat per contact and device: this one and another of its device with
  -- the contact become one, and the caller goes on with the one that stays.
  linked_chat_id := p_chat_id;
  IF NOT EXISTS (SELECT 1 FROM chat WHERE id = p_chat_id) THEN
    -- A contact merge above joined it into the chat of its device it kept.
    SELECT id INTO linked_chat_id FROM chat
    WHERE contact_id = survivor AND device_id = chat_row.device_id;
  ELSIF (SELECT contact_id FROM chat WHERE id = p_chat_id) IS DISTINCT FROM survivor THEN
    SELECT id INTO other FROM chat
    WHERE contact_id = survivor AND device_id = chat_row.device_id AND id <> p_chat_id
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
  END IF;
  linked_contact_id := survivor;
  RETURN NEXT;
END;
$$;

-- 4a's bridge: the identifiers of a person chat are still its own columns
-- (the LID or the phone JID, the phone, the BSUID, the IGSID, the username,
-- the name), written by its channel just before. Every writer of a person chat
-- calls this in that transaction, with the chat locked (TypeScript:
-- `core/database/chat-contact.ts`; Go: `linkChatContact`). 4c passes them to
-- `resolve_chat_contact` directly.
CREATE FUNCTION link_chat_contact(
  p_chat_id text,
  p_previous_bsuid text DEFAULT NULL,
  p_revive boolean DEFAULT true
)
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
      p_previous_bsuid,
      p_revive) AS r
  WHERE c.id = p_chat_id AND NOT c.is_group;
$$;

COMMIT;

-- The FK and the CHECK check the rows already there without blocking the
-- writes (every `contact_id` is null so far).
ALTER TABLE "chat" VALIDATE CONSTRAINT "chat_contact_id_account_id_fkey";
ALTER TABLE "chat" VALIDATE CONSTRAINT "chat_contact_chk";
