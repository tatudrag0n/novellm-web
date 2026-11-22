-- AI チャットの操作前バックアップで追加したテーブル(冪等)
-- 既存 D1 にこれだけを適用する場合:
--   npx wrangler d1 execute novellm-web --remote --file=./migrations/0003_add_ai_action_backups.sql
-- ※ このファイルの中身を Cloudflare ダッシュボードの D1 コンソールに貼る場合は、
--   下の SQL だけを貼ること(コマンド行は貼らない)。

CREATE TABLE IF NOT EXISTS ai_action_backups (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id text,
    label text NOT NULL DEFAULT '',
    reason text NOT NULL DEFAULT 'auto',
    payload text NOT NULL,
    images_json text NOT NULL DEFAULT '[]',
    created_at integer NOT NULL DEFAULT (unixepoch())
  );

CREATE INDEX IF NOT EXISTS idx_ai_backups_user_work ON ai_action_backups (user_id, work_id, created_at);
