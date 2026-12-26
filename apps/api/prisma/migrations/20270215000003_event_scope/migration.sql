BEGIN;
ALTER TABLE account_event ADD COLUMN batch_event_id text;
ALTER TABLE delivery_attempt ADD COLUMN scope_captured boolean NOT NULL DEFAULT false, ADD COLUMN scope_types text[] NOT NULL DEFAULT '{}',
 ADD COLUMN scope_channels text[] NOT NULL DEFAULT '{}', ADD COLUMN reserved boolean NOT NULL DEFAULT false;
-- Keep module/channel identifiers after a destination or its short-lived payload is gone.
CREATE FUNCTION capture_attempt_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  kinds text[];
  channels text[];
BEGIN
  NEW.reserved:=NEW.outcome IN ('sending','reserved');
  IF NEW.destination IN ('device','device_event') THEN
    SELECT ARRAY[type::text] INTO channels FROM device WHERE id=NEW.destination_id AND account_id=NEW.account_id;
  ELSIF NEW.destination IN ('agent','pull') THEN
    SELECT w.event_types,array_remove(ARRAY[coalesce(d.type::text,c.type::text)],NULL) INTO kinds,channels
      FROM agent_work w
      LEFT JOIN device d ON w.subject_type='device' AND d.id=w.subject_id
      LEFT JOIN chat c ON w.subject_type='chat' AND c.id=w.subject_id
      WHERE w.agent_id=NEW.destination_id AND w.account_id=NEW.account_id AND
        (w.id=NEW.event_id OR (w.subject_type='action' AND w.subject_id||':decided'=NEW.event_id)) LIMIT 1;
  ELSE
    SELECT ARRAY[e.type],array_remove(ARRAY[e.payload->>'channel'],NULL) INTO kinds,channels
      FROM account_event e WHERE e.account_id=NEW.account_id AND (e.id=NEW.event_id OR (e.type='chat.started' AND e.batch_id=NEW.event_id)) LIMIT 1;
    IF NOT FOUND THEN
      SELECT array_agg(DISTINCT type),array_remove(array_agg(DISTINCT payload->>'channel'),NULL)
      INTO kinds,channels FROM account_event WHERE account_id=NEW.account_id AND batch_event_id=NEW.event_id;
    END IF;
  END IF;
  NEW.scope_captured:=CASE WHEN NEW.destination IN ('agent','pull') THEN kinds IS NOT NULL
    WHEN NEW.destination IN ('device','device_event') THEN channels IS NOT NULL ELSE kinds IS NOT NULL END;
  NEW.scope_types:=coalesce(kinds,'{}');
  NEW.scope_channels:=coalesce(channels,'{}');
  RETURN NEW;
END;
$$;
CREATE TRIGGER capture_scope BEFORE INSERT ON delivery_attempt FOR EACH ROW EXECUTE FUNCTION capture_attempt_scope();
COMMIT;
