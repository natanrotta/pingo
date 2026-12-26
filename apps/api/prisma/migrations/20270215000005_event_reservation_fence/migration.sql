BEGIN;
-- A rotation or a stale worker must not erase attempts. Existing rows above
-- the cap can still be closed, without rewriting their historical count.
CREATE FUNCTION guard_event_budget() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.cycle < OLD.cycle OR (NEW.cycle=OLD.cycle AND NEW.attempts < OLD.attempts)
    OR (NEW.attempts>3 AND (NEW.cycle<>OLD.cycle OR NEW.attempts>OLD.attempts)) THEN
    RAISE EXCEPTION 'Invalid reservation counter transition' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_delivery_budget BEFORE UPDATE OF attempts,cycle ON webhook_delivery
  FOR EACH ROW EXECUTE FUNCTION guard_event_budget();
CREATE TRIGGER guard_work_budget BEFORE UPDATE OF attempts,cycle ON agent_work
  FOR EACH ROW EXECUTE FUNCTION guard_event_budget();
COMMIT;
