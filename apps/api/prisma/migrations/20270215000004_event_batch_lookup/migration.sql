CREATE INDEX CONCURRENTLY event_batch_lookup ON account_event(account_id,batch_event_id) WHERE batch_event_id IS NOT NULL;
