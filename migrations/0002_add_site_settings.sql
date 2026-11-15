-- サイト設定(サイト自体のレイアウト)で追加したテーブル(冪等)
-- 既存 D1 にこれだけを適用する場合:
--   npx wrangler d1 execute novellm-web --remote --file=./migrations/0002_add_site_settings.sql
-- ※ このファイルの中身を Cloudflare ダッシュボードの D1 コンソールに貼る場合は、
--   下の SQL だけを貼ること(コマンド行は貼らない)。

CREATE TABLE IF NOT EXISTS site_settings (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at integer NOT NULL DEFAULT (unixepoch())
  );
