-- The live stream (`PgLiveEventsListener`, `20261203120400_live_events`): the
-- deals of an origin changed. Every writer of `deal` tells it here, the
-- `contact_deals` trigger included (a contact deleted takes its deals, a
-- merge moves them), so none has to remember. One notice per origin per
-- statement, whatever rows it touched (an import makes up to 500 at once, a
-- renumber rewrites a stage): Postgres also delivers the identical notices of
-- a transaction once. It belongs to the account, not to a device: no `d`;
-- `p` is the origin. The tabs read the board again; no deal id is sent.
CREATE FUNCTION deal_changed_live() RETURNS trigger LANGUAGE plpgsql
SET search_path FROM CURRENT AS $$
BEGIN
  PERFORM pg_notify('live_events', json_build_object(
    'a', c.account_id, 't', 'deal.updated', 'p', c.pipeline_id
  )::text)
  FROM (SELECT DISTINCT account_id, pipeline_id FROM changed) c;
  RETURN NULL;
END $$;

-- A trigger with a transition table fires for one event: one per event. An
-- update reads only the new rows: a deal never changes origin (a move stays in
-- its pipeline), so the old ones name the same.
CREATE TRIGGER deal_live_created AFTER INSERT ON deal
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION deal_changed_live();

CREATE TRIGGER deal_live_updated AFTER UPDATE ON deal
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION deal_changed_live();

CREATE TRIGGER deal_live_deleted AFTER DELETE ON deal
  REFERENCING OLD TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION deal_changed_live();
