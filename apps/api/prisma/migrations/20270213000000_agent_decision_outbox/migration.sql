-- The work itself is the outbox. Commit it even if the producer dies before
-- scheduling the wake-up job. The partial unique key also covers old workers.
BEGIN;
CREATE FUNCTION enqueue_agent_answer(a ai_action) RETURNS void LANGUAGE sql AS $$
  INSERT INTO agent_work (id, account_id, agent_id, subject_type, subject_id,
    status, event_count, event_types, due_at, created_at, updated_at)
  SELECT gen_random_uuid()::text, a.account_id, a.agent_id, 'action', a.id,
    'queued', 1, ARRAY['action.decided'], a.updated_at, a.updated_at, a.updated_at
  FROM agent g
  WHERE g.id = a.agent_id AND g.account_id = a.account_id
    AND g.active AND g.deleted_at IS NULL AND g.queue_paused_at IS NULL
    AND COALESCE(g.hears ->> 'action.decided', 'true') <> 'false'
    AND a.mode = 'APPROVAL'
    AND ((a.status IN ('EXECUTED','FAILED','REFUSED') AND a.decided_at IS NOT NULL)
      OR a.status = 'EXPIRED')
    AND g.hears_since <= COALESCE(a.decided_at, a.expires_at, a.created_at + interval '72 hours')
  ON CONFLICT (agent_id, subject_id) WHERE subject_type = 'action' DO NOTHING;
$$;

CREATE FUNCTION write_agent_answer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM enqueue_agent_answer(NEW);
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_action_answer AFTER INSERT OR UPDATE OF status, decided_at ON ai_action
  FOR EACH ROW WHEN (NEW.mode = 'APPROVAL' AND NEW.status IN ('EXECUTED','FAILED','REFUSED','EXPIRED'))
  EXECUTE FUNCTION write_agent_answer();

-- During cutover pick up still recoverable decisions, never replay historical
-- work beyond the existing seven-day queue lifetime. No recurring time window.
DO $$
DECLARE act ai_action;
BEGIN
  FOR act IN SELECT a.* FROM ai_action a
    WHERE a.mode = 'APPROVAL' AND a.status IN ('EXECUTED','FAILED','REFUSED','EXPIRED')
      AND a.updated_at > (now() AT TIME ZONE 'UTC') - interval '7 days'
      AND NOT EXISTS (SELECT 1 FROM agent_work w WHERE w.agent_id = a.agent_id
        AND w.subject_type = 'action' AND w.subject_id = a.id)
  LOOP
    PERFORM enqueue_agent_answer(act);
  END LOOP;
END;
$$;
COMMIT;
