CREATE TABLE IF NOT EXISTS reply_targets_multi (
  admin_chat_id TEXT NOT NULL,
  admin_message_id INTEGER NOT NULL,
  visitor_chat_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (admin_chat_id, admin_message_id)
);

CREATE INDEX IF NOT EXISTS reply_targets_multi_question_id_idx
  ON reply_targets_multi (question_id);

CREATE TABLE IF NOT EXISTS reply_claims (
  question_id TEXT PRIMARY KEY,
  claimed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS reply_claims_claimed_at_idx
  ON reply_claims (claimed_at);
