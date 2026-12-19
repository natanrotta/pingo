-- Snapshot the catalog only at account creation. Later catalog inserts never
-- change existing grants or feature versions.
CREATE OR REPLACE FUNCTION initialize_account_features() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_feature(account_id, key)
  SELECT NEW.id, f.key FROM feature AS f;
  RETURN NEW;
END;
$$;
