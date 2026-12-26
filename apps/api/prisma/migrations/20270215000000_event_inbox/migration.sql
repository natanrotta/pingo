BEGIN;
CREATE TABLE event_inbox(
 id text PRIMARY KEY, account_id text NOT NULL REFERENCES account(id) ON DELETE CASCADE ON UPDATE CASCADE,
 source text NOT NULL, target_id text NOT NULL, kind text NOT NULL,
 body text, state text NOT NULL DEFAULT 'waiting', attempts integer NOT NULL DEFAULT 1 CHECK(attempts BETWEEN 1 AND 3),
 due_at timestamp(3) NOT NULL, created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, finished_at timestamp(3)
);
CREATE INDEX event_inbox_due_idx ON event_inbox(state,due_at,id);
CREATE INDEX event_inbox_account_idx ON event_inbox(account_id,created_at DESC,id DESC);
CREATE INDEX event_inbox_finished_idx ON event_inbox(finished_at);
CREATE TABLE lead_receipt(
 id text PRIMARY KEY, account_id text NOT NULL REFERENCES account(id) ON DELETE CASCADE ON UPDATE CASCADE,
 fingerprint text NOT NULL, result text, created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX lead_receipt_created_idx ON lead_receipt(created_at);
COMMIT;
