BEGIN;
ALTER TABLE feature ADD COLUMN active boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN feature.active IS 'Default for new accounts only. Existing account grants remain authoritative.';
UPDATE feature SET active = true WHERE key IN (
  'DEVICES','WHATSAPP_QR','WHATSAPP_OFFICIAL','TEMPLATES','INSTAGRAM',
  'INSTAGRAM_INTERACTIONS','INBOX','SCHEDULED_MESSAGES','CONTACTS',
  'CONTACT_IMPORTS','TAGS','PIPELINE','PIPELINE_WEBHOOKS','EMAIL_MARKETING',
  'AI_ACTIONS','PUBLIC_API','MCP','DEVICE_WEBHOOKS'
);
CREATE OR REPLACE FUNCTION initialize_account_features() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_feature(account_id, key)
  SELECT NEW.id, f.key FROM feature AS f WHERE f.active;
  RETURN NEW;
END;
$$;
COMMIT;
