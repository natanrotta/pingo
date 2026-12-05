-- Who a person is, read from the contact (contacts, Etapa 4b). The chat keeps
-- its identity columns, still written until 4c drops them, and no read uses
-- them for a person any more: the name and the photo are the contact's, the
-- phone, the username, the IGSID and the BSUID are its identities of the
-- chat's channel. A group keeps its name and its photo on the chat. The
-- databases start empty: nothing is moved, and what only linked the chats
-- written before contacts goes away.
BEGIN;

-- The channel of a chat's identities, by the type of its device. As
-- `resolve_chat_contact` maps them.
CREATE FUNCTION chat_channel(p_type device_type)
RETURNS messaging_channel
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT CASE p_type
    WHEN 'WHATSAPP' THEN 'WHATSAPP_WEB'::messaging_channel
    WHEN 'WHATSAPP_OFFICIAL' THEN 'WHATSAPP_CLOUD'::messaging_channel
    WHEN 'INSTAGRAM' THEN 'INSTAGRAM'::messaging_channel
  END;
$$;

-- A chat is searched by its person's contact (name and e-mail:
-- `contact_search_idx`; phone: `phone_search_idx`), by the phones and
-- usernames the channels gave (below), and a group by its name (below).
CREATE INDEX "messaging_identity_search_idx" ON "messaging_identity"
  USING gin ("account_id", "external_id" gin_trgm_ops)
  WHERE "identifier_type" IN ('PHONE', 'IG_USERNAME');
CREATE INDEX "chat_group_search_idx" ON "chat"
  USING gin ("account_id", search_fold("name") gin_trgm_ops)
  WHERE "is_group";

-- Every writer links its chat in the transaction that writes it: no chat
-- waits for a contact (the loop `contact-links` is gone).
DROP INDEX "chat_contact_pending_idx";
DROP FUNCTION chat_person_key(device_type, text, text, text, text, text);

-- The dashboard hears a chat whose person changed: its contact (a link, a
-- merge), or the contact's name or photo (a person renamed it on the Contacts
-- screen, a channel gave another name, the loop fetched a photo). As
-- 20261213100000_chat_soft_delete, plus `contact_id`.
DROP TRIGGER "chat_live" ON "chat";
CREATE TRIGGER "chat_live"
  AFTER UPDATE OF unread_count, name, username, avatar_key, deleted_at, contact_id ON chat
  FOR EACH ROW WHEN (
    NEW.unread_count < OLD.unread_count
    OR OLD.name IS DISTINCT FROM NEW.name
    OR OLD.username IS DISTINCT FROM NEW.username
    OR OLD.avatar_key IS DISTINCT FROM NEW.avatar_key
    OR (OLD.deleted_at IS NULL) <> (NEW.deleted_at IS NULL)
    OR OLD.contact_id IS DISTINCT FROM NEW.contact_id)
  EXECUTE FUNCTION chat_live();

CREATE FUNCTION contact_live() RETURNS trigger
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
BEGIN
  PERFORM live_event(c.account_id, 'chat.updated', c.device_id, c.id, NULL)
  FROM chat c WHERE c.contact_id = NEW.id;
  RETURN NULL;
END $$;

CREATE TRIGGER "contact_live"
  AFTER UPDATE OF name, avatar_key ON contact
  FOR EACH ROW WHEN (
    OLD.name IS DISTINCT FROM NEW.name
    OR OLD.avatar_key IS DISTINCT FROM NEW.avatar_key)
  EXECUTE FUNCTION contact_live();

COMMIT;
