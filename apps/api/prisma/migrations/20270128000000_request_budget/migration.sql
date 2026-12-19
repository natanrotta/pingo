CREATE TABLE request_budget (
  digest TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires_at TIMESTAMP(3) NOT NULL
);
CREATE INDEX request_budget_expires_at_idx ON request_budget(expires_at);
