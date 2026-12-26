CREATE INDEX CONCURRENTLY event_reservation_time ON delivery_attempt(started_at) WHERE reserved;
