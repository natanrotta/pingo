-- Separate, non-transactional migration: attempts are written on every POST.
CREATE INDEX CONCURRENTLY delivery_attempt_account_time_idx
  ON delivery_attempt (account_id, started_at DESC, id DESC);
