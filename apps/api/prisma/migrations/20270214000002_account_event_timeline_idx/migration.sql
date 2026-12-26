CREATE INDEX CONCURRENTLY account_event_timeline_idx ON account_event (account_id, created_at DESC, id DESC);
