CREATE TABLE IF NOT EXISTS reply_targets (
  admin_message_id INTEGER PRIMARY KEY,
  visitor_chat_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS processed_updates (
  update_id INTEGER PRIMARY KEY,
  processed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS processed_updates_processed_at_idx
  ON processed_updates (processed_at);
