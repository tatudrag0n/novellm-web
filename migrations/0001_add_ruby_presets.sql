-- ルビ/圏点プリセット機能で追加したテーブル(冪等)
-- 既存 D1 にこれだけを適用する場合:
--   npx wrangler d1 execute novellm-web --remote --file=./migrations/0001_add_ruby_presets.sql
-- ※ このファイルの中身を Cloudflare ダッシュボードの D1 コンソールに貼る場合は、
--   下の SQL だけを貼ること(コマンド行は貼らない)。

CREATE TABLE IF NOT EXISTS ruby_presets (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text REFERENCES works(id) ON DELETE CASCADE,
  name text NOT NULL,
  ruby_style text NOT NULL DEFAULT 'kanji',
  emph_style text NOT NULL DEFAULT 'dot',
  rules_json text NOT NULL DEFAULT '{}',
  is_default integer NOT NULL DEFAULT 0,
  created_at integer NOT NULL DEFAULT (unixepoch()),
  updated_at integer NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_ruby_presets_user ON ruby_presets (user_id, work_id);
