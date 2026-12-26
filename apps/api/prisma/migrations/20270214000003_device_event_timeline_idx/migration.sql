CREATE INDEX CONCURRENTLY device_event_timeline_idx ON device_event (device_id, created_at DESC, seq DESC);
