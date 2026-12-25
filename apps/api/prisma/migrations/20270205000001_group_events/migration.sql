-- A group has its name and its photo in its chat (a person's are the
-- contact's). The first name is no change. A new photo is known when WhatsApp
-- asks for it to be fetched again (`RecheckAvatar`, in the connector): the
-- file has a new key on every fetch, the same photo or not.
CREATE FUNCTION public.group_account_event() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO account_event (id, account_id, type, chat_id, source,
    assignee_user_id, assignee_agent_id, payload, occurred_at)
  SELECT gen_random_uuid()::text, NEW.account_id, 'chat.updated', NEW.id, 'system',
    NEW.assignee_user_id, NEW.assignee_agent_id,
    jsonb_build_object(
      'chatId', NEW.id, 'channel', NEW.type::text, 'deviceId', NEW.device_id,
      'isGroup', true,
      'fields', to_jsonb(array_remove(ARRAY[
        CASE WHEN OLD.name <> NEW.name THEN 'name' END,
        CASE WHEN OLD.avatar_checked_at IS NOT NULL AND NEW.avatar_checked_at IS NULL THEN 'avatar' END
      ], NULL))),
    now()
  FROM device d WHERE d.id = NEW.device_id AND NOT d.is_notifier;
  RETURN NULL;
END $$;

CREATE TRIGGER "group_account_event" AFTER UPDATE OF "name", "avatar_checked_at" ON "chat"
  FOR EACH ROW WHEN (NEW.is_group AND NEW.deleted_at IS NULL
    -- What an import brings did not happen now.
    AND current_setting('pingo.history_import', true) IS DISTINCT FROM 'on'
    AND (OLD.name <> NEW.name
      OR (OLD.avatar_checked_at IS NOT NULL AND NEW.avatar_checked_at IS NULL)))
  EXECUTE FUNCTION public.group_account_event();
