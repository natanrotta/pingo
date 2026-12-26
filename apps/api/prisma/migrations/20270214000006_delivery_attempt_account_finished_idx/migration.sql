CREATE INDEX CONCURRENTLY delivery_attempt_account_finished_idx ON delivery_attempt (account_id, finished_at);
