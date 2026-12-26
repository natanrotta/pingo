-- Seven-day reference from retained data only. Run on a replica. No payloads or tenant IDs in output.
BEGIN READ ONLY;
SET LOCAL statement_timeout='30s';
SET LOCAL timezone='UTC';
WITH facts AS (
 SELECT 'account' AS source,account_id,created_at,published_at,pg_column_size(payload) AS bytes
 FROM account_event WHERE created_at>=now()-interval '7 days'
 UNION ALL
 SELECT 'device',device.account_id,e.created_at,e.published_at,pg_column_size(e.payload)
 FROM device_event e JOIN device ON device.id=e.device_id WHERE e.created_at>=now()-interval '7 days'
), minutes AS (
 SELECT source,date_trunc('minute',created_at) AS minute,count(*) AS n FROM facts GROUP BY 1,2
), tenants AS (
 SELECT source,account_id,count(*) AS n FROM facts GROUP BY 1,2
)
SELECT source,min(created_at) AS first_retained,max(created_at) AS latest,count(*) AS facts,
 count(published_at) AS distributed,round(avg(bytes)) AS average_bytes,
 (SELECT max(n) FROM minutes m WHERE m.source=f.source) AS peak_per_minute,
 round(100.0*(SELECT max(n) FROM tenants t WHERE t.source=f.source)/count(*),2) AS largest_account_pct,
 percentile_disc(ARRAY[0.95,0.99]) WITHIN GROUP(ORDER BY extract(epoch FROM published_at-created_at)*1000) AS publish_p95_p99_ms
FROM facts f GROUP BY source;

SELECT destination,count(*) AS reservations,count(DISTINCT (account_id,event_id)) AS events,
 count(DISTINCT (account_id,event_id,destination_id,cycle)) AS destination_cycles,
 count(*) FILTER(WHERE outcome='accepted') AS http_accepted,
 count(*) FILTER(WHERE outcome='interrupted') AS interrupted,
 count(*) FILTER(WHERE http_code=429) AS rate_limited,
 count(*) FILTER(WHERE http_code>=500) AS server_errors,
 percentile_disc(ARRAY[0.95,0.99]) WITHIN GROUP(ORDER BY extract(epoch FROM finished_at-started_at)*1000)
 FILTER(WHERE http_code IS NOT NULL) AS reservation_p95_p99_ms
FROM delivery_attempt WHERE reserved AND started_at>=now()-interval '7 days'
GROUP BY destination;
ROLLBACK;
