PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS password_credentials (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  updated_at integer NOT NULL DEFAULT (unixepoch())
);
