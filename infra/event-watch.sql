-- Run on the primary with psql -XqAt -v ON_ERROR_STOP=1. No IDs or payloads.
BEGIN READ ONLY;
SET LOCAL statement_timeout='5s';
SET LOCAL timezone='UTC';
WITH heads AS (
 SELECT DISTINCT ON (account_webhook_id,device_id,agent_id,hook)
 account_webhook_id,device_id,agent_id,hook,next_attempt_at,claim_id
 FROM webhook_delivery WHERE status='PENDING'
 ORDER BY account_webhook_id,device_id,agent_id,hook,event_seq,id
), eligible AS (
 SELECT h.* FROM heads h
 LEFT JOIN account_webhook w ON w.id=h.account_webhook_id
 LEFT JOIN agent g ON g.id=h.agent_id
 LEFT JOIN device d ON d.id=h.device_id
 JOIN account a ON a.id=coalesce(w.account_id,g.account_id,d.account_id) AND a.deleted_at IS NULL
 WHERE CASE WHEN g.id IS NOT NULL THEN g.active AND g.queue_paused_at IS NULL AND g.deleted_at IS NULL
   AND 2=(SELECT count(*) FROM account_feature WHERE account_id=a.id AND key IN ('AI_ACTIONS','MCP'))
 ELSE w.paused_at IS NULL AND EXISTS(SELECT FROM account_feature WHERE account_id=a.id AND key='DEVICE_WEBHOOKS')
   AND (d.id IS NULL OR EXISTS(SELECT FROM account_feature WHERE account_id=a.id
      AND key=CASE WHEN d.type='WHATSAPP' THEN 'WHATSAPP_QR' ELSE d.type::text END)) END
), sweeps AS (
 SELECT name FROM (VALUES ('webhook-sweep'),('agent-work-sweep'),('event-sweep'),('event-inbox-sweep')) q(name)
 WHERE NOT EXISTS (SELECT FROM pgboss.job j WHERE j.name=q.name AND j.state='completed'
   AND j.completed_on>=now()-interval '150 seconds')
), suspicious AS (
 SELECT DISTINCT account_id,destination,destination_id,event_id,cycle,attempt
 FROM delivery_attempt WHERE reserved AND started_at>=now()-interval '5 minutes'
), budget AS (
 SELECT count(*) AS over_budget FROM suspicious s WHERE s.attempt>3 OR
   (SELECT count(*) FROM delivery_attempt d WHERE d.reserved AND d.account_id=s.account_id
    AND d.destination=s.destination AND d.destination_id=s.destination_id AND d.event_id=s.event_id
    AND d.cycle=s.cycle AND d.attempt=s.attempt)>1
), attempts AS (
 SELECT (SELECT over_budget FROM budget) AS over_budget,
 count(*) FILTER(WHERE outcome='interrupted') AS uncertain,
 count(*) FILTER(WHERE outcome='failed') AS failed,
 count(*) FILTER(WHERE outcome='accepted') AS accepted,
 count(*) FILTER(WHERE http_code=429) AS rate_limited,
 count(*) FILTER(WHERE http_code>=500) AS server_errors,
 count(*) FILTER(WHERE outcome='retry') AS retries,
 round(percentile_cont(0.95) WITHIN GROUP (ORDER BY extract(epoch from (finished_at-started_at))*1000)
 FILTER (WHERE http_code IS NOT NULL)) AS p95_http_ms
 FROM delivery_attempt WHERE finished_at>=now()-interval '5 minutes'
), health AS (
 SELECT attempts.*,
 (SELECT count(*) FROM sweeps) missing_sweeps,
 (SELECT count(*) FROM account_event_stream WHERE last_seq>1932735282)+
 (SELECT count(*) FROM device_event_stream WHERE last_seq>1932735282) AS sequence_risk,
 (SELECT count(*) FROM agent_work WHERE status='no_answer' AND finished_at>=now()-interval '5 minutes') no_answer,
 (SELECT count(*) FROM agent_work WHERE confirmed_at>=now()-interval '5 minutes') confirmed,
 (SELECT count(*) FROM pgboss.job WHERE state='failed' AND completed_on>=now()-interval '5 minutes'
    AND name IN ('event-inbox','event-relay','event-deliver','agent-dispatch','webhook-relay','webhook-deliver')) failed_jobs,
 (SELECT count(*) FROM eligible WHERE next_attempt_at<now()-interval '5 seconds') delayed_lines,
 (SELECT count(*) FROM eligible WHERE claim_id IS NOT NULL AND next_attempt_at<now()) expired_leases,
 (SELECT count(*) FROM webhook_delivery WHERE status='PENDING' AND created_at<now()-interval '6 days') retention_risk,
 (SELECT count(*) FROM account_event WHERE seq IS NULL AND created_at<now()-interval '5 minutes') stale_events,
 (SELECT count(*) FROM account_event_batch WHERE due_at<now()-interval '5 minutes') stale_batches,
 (SELECT count(*) FROM event_inbox WHERE finished_at IS NULL AND due_at<now()-interval '5 minutes') stale_inputs,
 (SELECT count(*) FROM event_inbox WHERE finished_at>=now()-interval '5 minutes' AND state NOT IN ('ignored','applied')) lost_inputs,
 (SELECT count(*) FROM device_event_stream WHERE last_seq>relayed_seq) device_lag,
 (SELECT count(*) FROM agent_work WHERE status='delivered' AND expires_at<now()-interval '150 seconds') confirmation_overdue,
 (SELECT count(*) FROM account_event WHERE disposition='quarantined' AND published_at>=now()-interval '5 minutes')+
 (SELECT count(*) FROM device_event WHERE disposition='quarantined' AND published_at>=now()-interval '5 minutes') quarantined
 FROM attempts
)
SELECT CASE WHEN over_budget+uncertain+sequence_risk+failed_jobs+missing_sweeps+retention_risk+stale_events+stale_batches+stale_inputs+
  lost_inputs+confirmation_overdue+quarantined>0 THEN 'alert'
 WHEN delayed_lines>0 OR device_lag>0 THEN 'delay' ELSE 'ok' END,
 row_to_json(health) FROM health;
ROLLBACK;
