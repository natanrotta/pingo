-- Run with psql -v pilot=... -v control=... -v module=...
-- Output contains no account identifiers or customer data. An empty result,
-- missing account or duplicate target must never be interpreted as success.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
WITH targets(cohort, account_id) AS (
  VALUES ('pilot', :'pilot'), ('control', :'control')
), state AS (
  SELECT t.cohort, a.feature_version,
         a.id IS NOT NULL AS active_account,
         f.key IS NOT NULL AS known_module,
         af.key IS NOT NULL AS selected,
         EXISTS (
           SELECT 1 FROM account_membership m
           JOIN "user" u ON u.id=m.user_id AND u.status='ACTIVE' AND u.deleted_at IS NULL
           WHERE m.account_id=a.id AND m.deleted_at IS NULL AND m.is_owner
         ) AS active_owner
  FROM targets t
  LEFT JOIN account a ON a.id=t.account_id AND a.deleted_at IS NULL
  LEFT JOIN feature f ON f.key=:'module'
  LEFT JOIN account_feature af ON af.account_id=a.id AND af.key=f.key
)
SELECT cohort, feature_version, active_account, active_owner, known_module, selected,
       (:'pilot' <> :'control' AND bool_and(active_account AND active_owner AND known_module) OVER ())
         AS valid_targets
FROM state ORDER BY cohort;
COMMIT;
