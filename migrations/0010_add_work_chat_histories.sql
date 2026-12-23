-- AIチャットの会話履歴（ユーザー×作品で1件、メッセージ列はJSON）
CREATE TABLE IF NOT EXISTS work_chat_histories (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  messages text NOT NULL DEFAULT '[]',
  created_at integer NOT NULL DEFAULT (unixepoch()),
  updated_at integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, work_id)
);
