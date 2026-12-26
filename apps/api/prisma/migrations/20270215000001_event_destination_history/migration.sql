BEGIN;
-- Do not depend on the order of FK cascades for the tenant of a cancellation.
CREATE FUNCTION before_destination_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='device' THEN DELETE FROM webhook_delivery WHERE device_id=OLD.id;
  ELSIF TG_TABLE_NAME='agent' THEN DELETE FROM webhook_delivery WHERE agent_id=OLD.id;
  ELSE DELETE FROM webhook_delivery WHERE account_webhook_id=OLD.id;
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER device_delivery_cleanup BEFORE DELETE ON device FOR EACH ROW EXECUTE FUNCTION before_destination_delete();
CREATE TRIGGER agent_delivery_cleanup BEFORE DELETE ON agent FOR EACH ROW EXECUTE FUNCTION before_destination_delete();
CREATE TRIGGER account_delivery_cleanup BEFORE DELETE ON account_webhook FOR EACH ROW EXECUTE FUNCTION before_destination_delete();

-- Revision IDs also order changes made in the same millisecond. No URLs or secrets.
CREATE TABLE destination_revision (
 id bigserial PRIMARY KEY,
 account_id text NOT NULL REFERENCES account(id) ON DELETE CASCADE ON UPDATE CASCADE,
 destination text NOT NULL, destination_id text NOT NULL, hook text,
 operator_id text, reason text NOT NULL, created_at timestamp(3) NOT NULL DEFAULT (clock_timestamp() AT TIME ZONE 'UTC')
);
CREATE INDEX destination_revision_account_idx ON destination_revision(account_id,created_at DESC,id DESC);
CREATE INDEX destination_revision_time_idx ON destination_revision(created_at);
CREATE FUNCTION record_destination_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 tenant text;
 target text;
 kind text;
 line text;
 reason text := 'configured';
BEGIN
 IF TG_TABLE_NAME='device_webhook' THEN
   kind:='device'; target:=NEW.device_id; line:=NEW.hook;
   SELECT account_id INTO tenant FROM device WHERE id=target;
   IF TG_OP='UPDATE' THEN
     IF OLD.url IS NOT DISTINCT FROM NEW.url AND OLD.secret_encrypted IS NOT DISTINCT FROM NEW.secret_encrypted THEN RETURN NEW; END IF;
     UPDATE webhook_delivery SET next_attempt_at=clock_timestamp() AT TIME ZONE 'UTC',
        claim_id=NULL,last_status_code=NULL,last_error=NULL
        WHERE device_id=target AND hook=line AND status='PENDING';
   END IF;
   IF NEW.url IS NULL THEN reason:='revoked'; END IF;
 ELSIF TG_TABLE_NAME='agent' THEN
   kind:='agent'; target:=NEW.id; tenant:=NEW.account_id;
   IF OLD.response_webhook_url IS NOT DISTINCT FROM NEW.response_webhook_url AND OLD.response_webhook_secret IS NOT DISTINCT FROM NEW.response_webhook_secret
      AND OLD.active=NEW.active AND OLD.deleted_at IS NOT DISTINCT FROM NEW.deleted_at
      AND OLD.queue_paused_at IS NOT DISTINCT FROM NEW.queue_paused_at THEN RETURN NEW; END IF;
   IF NEW.response_webhook_url IS NULL OR NOT NEW.active OR NEW.deleted_at IS NOT NULL THEN reason:='revoked';
   ELSIF NEW.queue_paused_at IS NOT NULL THEN reason:='paused'; END IF;
 ELSE
   kind:='account'; target:=OLD.id; tenant:=OLD.account_id;
   IF TG_OP='DELETE' THEN reason:='revoked';
   ELSIF OLD.url=NEW.url AND OLD.sealed_secret=NEW.sealed_secret AND OLD.event_types=NEW.event_types AND OLD.pipeline_ids=NEW.pipeline_ids AND OLD.paused_at IS NOT DISTINCT FROM NEW.paused_at THEN RETURN NEW;
   ELSIF NEW.paused_at IS NOT NULL THEN reason:='paused'; END IF;
 END IF;
 IF EXISTS(SELECT FROM account WHERE id=tenant) THEN
   INSERT INTO destination_revision(account_id,destination,destination_id,hook,operator_id,reason)
   VALUES(tenant,kind,target,line,nullif(current_setting('pingo.operator',true),''),reason);
 END IF;
 RETURN NULL;
END;
$$;
CREATE TRIGGER webhook_revision AFTER UPDATE OR DELETE ON account_webhook FOR EACH ROW EXECUTE FUNCTION record_destination_change();
CREATE TRIGGER agent_revision AFTER UPDATE OF response_webhook_url,response_webhook_secret,active,deleted_at,queue_paused_at ON agent FOR EACH ROW EXECUTE FUNCTION record_destination_change();
CREATE TRIGGER device_revision AFTER INSERT OR UPDATE ON device_webhook FOR EACH ROW EXECUTE FUNCTION record_destination_change();
COMMIT;
