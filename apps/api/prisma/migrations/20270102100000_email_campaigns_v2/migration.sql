-- E-mail campaigns v2: no A/B test, the plan's daily quota beside the user's
-- daily limit, and the campaigns on the dashboard's live stream.

-- A campaign is just a campaign: the A/B/C/D test is gone, with its
-- hand-written indexes and CHECK (`20261228100000_email_campaigns`).
DROP INDEX "email_campaign_recipient_ab_key";
DROP INDEX "email_campaign_ab_label_key";
DROP INDEX "email_campaign_ab_group_id_idx";
ALTER TABLE "email_campaign" DROP CONSTRAINT "email_campaign_ab_chk";

ALTER TABLE "email_campaign"
    DROP COLUMN "ab_group_id",
    DROP COLUMN "ab_group_name",
    DROP COLUMN "ab_label";

ALTER TABLE "email_campaign_recipient" DROP COLUMN "ab_group_id";

-- The MillionSend plan's daily quota, read on connect, on a key replaced and
-- at each "Testar conexão". `daily_limit` is now the user's choice, from 1 to
-- it: until now it was the plan's, so it is the backfill.
ALTER TABLE "millionsend_connector_auth" ADD COLUMN "plan_daily_limit" INTEGER;
UPDATE "millionsend_connector_auth" SET "plan_daily_limit" = "daily_limit";
ALTER TABLE "millionsend_connector_auth" ALTER COLUMN "plan_daily_limit" SET NOT NULL;

-- The live stream (`PgLiveEventsListener`, `20261203120400_live_events`):
-- a campaign changed, or its recipients did (saved, sent, a MillionSend
-- event). One notice per campaign per statement, whatever rows it touched (a
-- campaign's audience is up to 10 000 rows, saved in chunks: Postgres also
-- delivers the identical notices of a transaction once). It belongs to the
-- account, not to a device: no `d`; `e` is the campaign.
CREATE FUNCTION email_campaign_live(p_account text, p_campaign text)
RETURNS void LANGUAGE sql
SET search_path FROM CURRENT AS $$
  SELECT pg_notify('live_events', json_build_object(
    'a', p_account, 't', 'email_campaign.updated', 'e', p_campaign
  )::text)
$$;

CREATE FUNCTION email_campaign_changed_live() RETURNS trigger LANGUAGE plpgsql
SET search_path FROM CURRENT AS $$
BEGIN
  PERFORM email_campaign_live(c.account_id, c.id)
  FROM (SELECT DISTINCT account_id, id FROM changed) c;
  RETURN NULL;
END $$;

CREATE FUNCTION email_recipient_changed_live() RETURNS trigger LANGUAGE plpgsql
SET search_path FROM CURRENT AS $$
BEGIN
  PERFORM email_campaign_live(r.account_id, r.campaign_id)
  FROM (SELECT DISTINCT account_id, campaign_id FROM changed) r;
  RETURN NULL;
END $$;

-- A trigger with a transition table fires for one event: one per event.
CREATE TRIGGER email_campaign_live_created AFTER INSERT ON email_campaign
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION email_campaign_changed_live();

CREATE TRIGGER email_campaign_live_updated AFTER UPDATE ON email_campaign
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION email_campaign_changed_live();

CREATE TRIGGER email_recipient_live_created
  AFTER INSERT ON email_campaign_recipient
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION email_recipient_changed_live();

CREATE TRIGGER email_recipient_live_updated
  AFTER UPDATE ON email_campaign_recipient
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION email_recipient_changed_live();
