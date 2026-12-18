-- Aggregate only. Never use this snapshot to delete objects.
WITH pending AS (
  SELECT attempts, created_at, next_at,
         EXISTS (SELECT 1 FROM message m WHERE m.media_key = d.key) AS referenced
  FROM media_deletion d
)
SELECT count(*) AS pending,
       count(*) FILTER (WHERE referenced) AS still_referenced,
       count(*) FILTER (WHERE NOT referenced AND next_at <= now()) AS eligible,
       count(*) FILTER (WHERE NOT referenced AND next_at > now()) AS leased,
       count(*) FILTER (WHERE attempts > 1) AS retried,
       min(created_at) AS oldest_pending,
       max(attempts) AS max_attempts
FROM pending;
