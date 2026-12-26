CREATE INDEX CONCURRENTLY device_event_quarantine_idx ON device_event (device_id, published_at) WHERE disposition='quarantined';
