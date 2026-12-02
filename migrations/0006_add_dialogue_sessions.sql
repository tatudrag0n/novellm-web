-- 人物同士の対話シミュレーションのセッション保存
CREATE TABLE IF NOT EXISTS dialogue_sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  character_ids text NOT NULL DEFAULT '[]',
  situation text NOT NULL DEFAULT '',
  lines text NOT NULL DEFAULT '[]',
  created_at integer NOT NULL DEFAULT (unixepoch()),
  updated_at integer NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_dialogue_work ON dialogue_sessions (work_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_dialogue_user ON dialogue_sessions (user_id, updated_at);
