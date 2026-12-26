BEGIN;
ALTER TABLE webhook_delivery ADD COLUMN claim_id text;
ALTER TABLE agent_work ADD COLUMN confirmed_at timestamp(3),
                       ADD COLUMN requires_confirmation boolean;

-- No FK to the short-lived delivery. No URL, signature, response or payload.
CREATE TABLE delivery_attempt (
  id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES account(id) ON DELETE CASCADE ON UPDATE CASCADE,
  destination text NOT NULL,
  destination_id text NOT NULL,
  event_id text NOT NULL,
  delivery_id text,
  attempt integer NOT NULL,
  started_at timestamp(3) NOT NULL,
  finished_at timestamp(3),
  outcome text NOT NULL,
  http_code integer,
  error text,
  next_at timestamp(3)
);
CREATE INDEX delivery_attempt_history_idx ON delivery_attempt
  (account_id, destination_id, event_id, started_at DESC, id DESC);
CREATE INDEX delivery_attempt_finished_idx ON delivery_attempt (finished_at);

-- Covers all workers, including those still on the previous version. A new
-- reservation closes a lost one even if a resend reset the attempt counter.
CREATE FUNCTION audit_webhook_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  at_utc timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
  tenant text;
  kind text;
  target text;
  eid text := COALESCE(OLD.event_id, 'evt_' || OLD.device_id || '_' || OLD.event_seq);
  result text;
  claiming boolean := TG_OP = 'UPDATE' AND NEW.status = 'PENDING' AND NEW.attempts > OLD.attempts;
  removing boolean := TG_OP = 'DELETE' AND OLD.status = 'PENDING';
BEGIN
  IF OLD.claim_id IS NOT NULL THEN
    result := CASE
      WHEN TG_OP = 'DELETE' OR claiming OR NEW.attempts = 0 THEN 'interrupted'
      WHEN NEW.status = 'DELIVERED' THEN 'accepted'
      WHEN NEW.status = 'DEAD' THEN 'failed'
      ELSE 'retry' END;
    UPDATE delivery_attempt SET finished_at = at_utc, outcome = result,
      http_code = CASE WHEN result <> 'interrupted' THEN NEW.last_status_code END,
      error = CASE WHEN result IN ('failed','retry') THEN NEW.last_error END,
      next_at = CASE WHEN result = 'retry' THEN NEW.next_attempt_at END
    WHERE id = OLD.claim_id AND finished_at IS NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.claim_id := NULL;
    IF NEW.attempts = 0 AND NEW.status = 'PENDING' THEN
      NEW.last_status_code := NULL;
      NEW.last_error := NULL;
    END IF;
  END IF;
  IF claiming OR removing THEN
    IF OLD.agent_id IS NOT NULL THEN
      kind := 'agent'; target := OLD.agent_id;
      SELECT account_id INTO tenant FROM agent WHERE id = target;
    ELSIF OLD.account_webhook_id IS NOT NULL THEN
      kind := 'account'; target := OLD.account_webhook_id;
      SELECT account_id INTO tenant FROM account_webhook WHERE id = target;
    ELSE
      kind := 'device'; target := OLD.device_id;
      SELECT account_id INTO tenant FROM device WHERE id = target;
    END IF;
    IF tenant IS NOT NULL AND EXISTS (SELECT 1 FROM account WHERE id = tenant) THEN
      IF claiming THEN
        NEW.claim_id := gen_random_uuid()::text;
        INSERT INTO delivery_attempt(id, account_id, destination, destination_id,
          event_id, delivery_id, attempt, started_at, outcome, next_at)
        VALUES (NEW.claim_id, tenant, kind, target, eid, OLD.id, NEW.attempts, at_utc,
          'sending', NEW.next_attempt_at);
      ELSE
        INSERT INTO delivery_attempt(id, account_id, destination, destination_id,
          event_id, delivery_id, attempt, started_at, finished_at, outcome)
        VALUES (gen_random_uuid()::text, tenant, kind, target, eid, OLD.id,
          OLD.attempts, at_utc, at_utc,
          CASE WHEN OLD.created_at <= at_utc - interval '7 days' THEN 'expired' ELSE 'cancelled' END);
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER webhook_attempt BEFORE UPDATE OF attempts, status, next_attempt_at OR DELETE ON webhook_delivery
  FOR EACH ROW EXECUTE FUNCTION audit_webhook_attempt();

-- Snapshot the contract at dispatch. A settings change during a retry must
-- not turn an outstanding acknowledgement into an implicit success.
CREATE FUNCTION audit_work_transition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  at_utc timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF NEW.status = 'sending' AND OLD.status <> 'sending' THEN
    SELECT confirms_done INTO NEW.requires_confirmation FROM agent WHERE id = NEW.agent_id;
  ELSIF OLD.status = 'sending' AND NEW.confirmed_at IS NULL
    AND NEW.delivered_at IS NOT NULL AND NEW.status IN ('done','delivered') AND OLD.requires_confirmation IS NOT NULL THEN
    IF OLD.requires_confirmation THEN
      NEW.status := 'delivered';
      NEW.finished_at := NULL;
      NEW.expires_at := COALESCE(NEW.expires_at, at_utc + interval '30 minutes');
    ELSE
      NEW.status := 'done';
      NEW.expires_at := NULL;
      NEW.finished_at := COALESCE(NEW.finished_at, at_utc);
    END IF;
  END IF;
  IF OLD.via = 'pull' AND OLD.status = 'delivered' AND NEW.status <> 'delivered' THEN
    UPDATE delivery_attempt SET finished_at = at_utc, next_at = NULL, error = NEW.error,
      outcome = CASE NEW.status WHEN 'done' THEN 'confirmed' WHEN 'queued' THEN 'retry' ELSE 'failed' END
    WHERE account_id = OLD.account_id AND destination_id = OLD.agent_id AND event_id = OLD.id
      AND destination = 'pull' AND finished_at IS NULL;
  END IF;
  IF NEW.via = 'pull' AND NEW.status = 'delivered' AND OLD.status <> 'delivered' THEN
    NEW.requires_confirmation := true;
    INSERT INTO delivery_attempt(id, account_id, destination, destination_id,
      event_id, attempt, started_at, outcome, next_at)
    VALUES (gen_random_uuid()::text, NEW.account_id, 'pull', NEW.agent_id,
      NEW.id, NEW.attempts, at_utc, 'reserved', NEW.expires_at);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER work_transition BEFORE UPDATE OF status ON agent_work
  FOR EACH ROW EXECUTE FUNCTION audit_work_transition();

-- Record an undistributed source expiring. Only identifiers survive.
CREATE FUNCTION audit_event_expiry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  at_utc timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
  tenant text;
  target text;
  eid text;
BEGIN
  IF TG_TABLE_NAME = 'device_event' THEN
    SELECT d.account_id INTO tenant FROM device d JOIN device_event_stream s ON s.device_id = d.id
      WHERE d.id = OLD.device_id AND s.relayed_seq < OLD.seq;
    target := OLD.device_id; eid := 'evt_' || target || '_' || OLD.seq;
  ELSE
    tenant := OLD.account_id; target := OLD.account_id; eid := OLD.id;
  END IF;
  IF tenant IS NOT NULL AND EXISTS (SELECT 1 FROM account WHERE id = tenant) THEN
    INSERT INTO delivery_attempt (id, account_id, destination, destination_id, event_id,
      attempt, started_at, finished_at, outcome, error)
    VALUES (gen_random_uuid()::text, tenant, TG_TABLE_NAME, target, eid, 0,
      OLD.created_at, at_utc, 'expired', 'not_relayed');
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER device_event_expiry BEFORE DELETE ON device_event
  FOR EACH ROW WHEN (OLD.created_at < (now() AT TIME ZONE 'UTC') - interval '7 days')
  EXECUTE FUNCTION audit_event_expiry();
CREATE TRIGGER account_event_expiry BEFORE DELETE ON account_event
  FOR EACH ROW WHEN (OLD.seq IS NULL AND OLD.ordinal IS NOT NULL AND
    OLD.created_at < (now() AT TIME ZONE 'UTC') - interval '30 days')
  EXECUTE FUNCTION audit_event_expiry();
COMMIT;
