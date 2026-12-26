CREATE INDEX CONCURRENTLY account_event_quarantine_idx ON account_event (account_id, published_at) WHERE disposition='quarantined';
