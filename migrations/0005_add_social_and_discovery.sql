-- 読者ループ（発見→継続→反応）のためのスキーマ追加
-- 作品の棚情報
ALTER TABLE works ADD COLUMN genre text NOT NULL DEFAULT '';
ALTER TABLE works ADD COLUMN tags text NOT NULL DEFAULT '[]';
ALTER TABLE works ADD COLUMN status text NOT NULL DEFAULT 'serializing';

-- 話の予約投稿（NULL = 即時公開。公開側の表示は publish_at <= 現在時刻 の話だけ）
ALTER TABLE units ADD COLUMN publish_at integer;

-- 日次 PV 集計（unit_id = '' は作品ページ自体）
CREATE TABLE IF NOT EXISTS page_views (
  id text PRIMARY KEY,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  unit_id text NOT NULL DEFAULT '',
  date text NOT NULL,
  count integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_page_views_unique ON page_views (work_id, unit_id, date);
CREATE INDEX IF NOT EXISTS idx_page_views_date ON page_views (date);

CREATE TABLE IF NOT EXISTS work_likes (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  created_at integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, work_id)
);

CREATE TABLE IF NOT EXISTS unit_likes (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unit_id text NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  created_at integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, unit_id)
);

CREATE TABLE IF NOT EXISTS bookmarks (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  created_at integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, work_id)
);
CREATE INDEX IF NOT EXISTS idx_bookmarks_work ON bookmarks (work_id);

CREATE TABLE IF NOT EXISTS follows (
  follower_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (follower_id, author_id)
);
CREATE INDEX IF NOT EXISTS idx_follows_author ON follows (author_id);

CREATE TABLE IF NOT EXISTS comments (
  id text PRIMARY KEY,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  unit_id text REFERENCES units(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id text REFERENCES comments(id) ON DELETE CASCADE,
  body text NOT NULL,
  hidden integer NOT NULL DEFAULT 0,
  created_at integer NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_comments_work ON comments (work_id, unit_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  work_id text REFERENCES works(id) ON DELETE CASCADE,
  unit_id text,
  message text NOT NULL DEFAULT '',
  is_read integer NOT NULL DEFAULT 0,
  created_at integer NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, is_read, created_at);

CREATE TABLE IF NOT EXISTS activity_posts (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text REFERENCES works(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at integer NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_activity_user ON activity_posts (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_work ON activity_posts (work_id, created_at);
