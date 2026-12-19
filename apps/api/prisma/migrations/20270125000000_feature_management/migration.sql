CREATE TABLE platform_operator (
  user_id TEXT PRIMARY KEY,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE account_feature_change (
  account_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  operator_id TEXT NOT NULL,
  previous TEXT[] NOT NULL,
  selected TEXT[] NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(account_id,version)
);
