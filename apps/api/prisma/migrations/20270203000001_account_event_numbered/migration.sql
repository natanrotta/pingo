-- Everything already in the log is numbered here, so the relay finds nothing
-- old to deliver. What is written from now on has no position until it.
WITH numbered AS (
  SELECT id, row_number() OVER (PARTITION BY account_id ORDER BY occurred_at, id) AS seq
  FROM account_event)
UPDATE account_event e SET seq = n.seq FROM numbered n WHERE n.id = e.id;

-- The first event of an account can come in between the two statements: it has
-- no number yet, and the relay makes the account's row when it gives it one.
INSERT INTO account_event_stream (account_id, last_seq)
  SELECT account_id, max(seq) FROM account_event WHERE seq IS NOT NULL
  GROUP BY account_id;
