-- Last 15 minutes of pg-boss snapshots. Read only, no job payloads.
WITH recent AS (
  SELECT name, captured_on, ready_count, deferred_count, active_count,
         ready_oldest_seconds, completed_delta, failed_delta
  FROM pgboss.queue_stats
  WHERE captured_on >= now() - interval '15 minutes'
), summary AS (
  SELECT name, count(*) AS samples,
         max(active_count) AS peak_active,
         max(ready_oldest_seconds) AS peak_wait_s,
         sum(completed_delta) AS completed,
         sum(failed_delta) AS failed
  FROM recent
  GROUP BY name
), latest AS (
  SELECT DISTINCT ON (name) name, captured_on, ready_count, deferred_count,
         active_count, ready_oldest_seconds
  FROM recent
  ORDER BY name, captured_on DESC
)
SELECT name, captured_on, samples, ready_count, deferred_count, active_count,
       peak_active, ready_oldest_seconds, peak_wait_s, completed, failed,
       round(100.0 * failed / nullif(completed + failed, 0), 2) AS failure_pct
FROM latest JOIN summary USING (name)
ORDER BY ready_oldest_seconds DESC NULLS LAST, name;
