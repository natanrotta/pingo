-- A cycle starts only on explicit replay. Historical attempts have no known cycle.
BEGIN;
ALTER TABLE webhook_delivery ADD COLUMN cycle integer NOT NULL DEFAULT 1;
ALTER TABLE agent_work ADD COLUMN cycle integer NOT NULL DEFAULT 1;
ALTER TABLE delivery_attempt ADD COLUMN cycle integer;
ALTER TABLE account_event ADD COLUMN published_at timestamp(3), ADD COLUMN disposition text;
ALTER TABLE device_event ADD COLUMN published_at timestamp(3), ADD COLUMN disposition text;

CREATE OR REPLACE FUNCTION audit_webhook_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  at_utc timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
  tenant text;
  kind text;
  target text;
  eid text := COALESCE(OLD.event_id, 'evt_' || OLD.device_id || '_' || OLD.event_seq);
  result text;
  claiming boolean := TG_OP = 'UPDATE' AND NEW.status = 'PENDING' AND OLD.status = 'PENDING' AND NEW.attempts > OLD.attempts;
  removing boolean := TG_OP = 'DELETE' AND OLD.status = 'PENDING';
BEGIN
  -- Old binaries must never authorize attempt four during rolling updates.
  IF claiming AND NEW.attempts > 3 THEN
    RAISE EXCEPTION 'Delivery reservation limit exceeded' USING ERRCODE='23514';
  END IF;
  IF OLD.claim_id IS NOT NULL THEN
    result := CASE
      WHEN TG_OP = 'DELETE' OR claiming OR NEW.attempts = 0 OR NEW.claim_id IS NULL THEN 'interrupted'
      WHEN NEW.status = 'DEAD' AND NEW.last_error = 'outcome_unknown' THEN 'interrupted'
      WHEN NEW.status = 'DELIVERED' THEN 'accepted'
      WHEN NEW.status = 'DEAD' THEN 'failed'
      ELSE 'retry' END;
    UPDATE delivery_attempt SET finished_at = at_utc, outcome = result,
      http_code = CASE WHEN result <> 'interrupted' THEN NEW.last_status_code END,
      error = CASE WHEN result IN ('failed','retry') THEN NEW.last_error
                   WHEN result = 'interrupted' AND TG_OP = 'UPDATE' AND NEW.last_error='outcome_unknown' THEN 'outcome_unknown' END,
      cycle = OLD.cycle, next_at = CASE WHEN result = 'retry' THEN NEW.next_attempt_at END
    WHERE id = OLD.claim_id AND finished_at IS NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.claim_id := NULL;
    IF NEW.attempts = 0 AND NEW.status = 'PENDING' THEN
      NEW.last_status_code := NULL;
      NEW.last_error := NULL;
    END IF;
  END IF;
  IF claiming OR removing OR (NEW.status = 'DEAD' AND OLD.status='PENDING' AND OLD.claim_id IS NULL) THEN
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
          event_id, delivery_id, cycle, attempt, started_at, outcome, next_at)
        VALUES (NEW.claim_id, tenant, kind, target, eid, OLD.id, NEW.cycle, NEW.attempts, at_utc,
          'sending', NEW.next_attempt_at);
      ELSE
        INSERT INTO delivery_attempt(id, account_id, destination, destination_id,
          event_id, delivery_id, cycle, attempt, started_at, finished_at, outcome, error)
        VALUES (gen_random_uuid()::text, tenant, kind, target, eid, OLD.id, OLD.cycle,
          OLD.attempts, at_utc, at_utc,
          CASE WHEN NOT removing AND NEW.last_error='attempts_exhausted' THEN 'failed'
               WHEN (NOT removing AND NEW.last_error='expired') OR OLD.created_at <= at_utc - interval '7 days' THEN 'expired' ELSE 'cancelled' END,
          CASE WHEN NOT removing THEN NEW.last_error END);
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION audit_work_transition() RETURNS trigger LANGUAGE plpgsql AS $$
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
    IF NEW.attempts > 3 THEN
      RAISE EXCEPTION 'Pull reservation limit exceeded' USING ERRCODE='23514';
    END IF;
    NEW.requires_confirmation := true;
    INSERT INTO delivery_attempt(id, account_id, destination, destination_id,
      event_id, cycle, attempt, started_at, outcome, next_at)
    VALUES (gen_random_uuid()::text, NEW.account_id, 'pull', NEW.agent_id,
      NEW.id, NEW.cycle, NEW.attempts, at_utc, 'reserved', NEW.expires_at);
  END IF;
  RETURN NEW;
END;
$$;
COMMIT;
