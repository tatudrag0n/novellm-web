-- 話ごとの公開（一話ずつ公開）と作品の5段階評価
-- units.visibility: 既定は private。既存の公開中作品の話は公開として引き継ぎ、
-- 公開中作品の表示が壊れないようにする。非公開作品の話は private のまま。
ALTER TABLE units ADD COLUMN visibility text NOT NULL DEFAULT 'private';
ALTER TABLE units ADD COLUMN published_at integer;
UPDATE units
SET visibility = 'public',
    published_at = COALESCE(
      published_at,
      (SELECT published_at FROM works WHERE works.id = units.work_id),
      unixepoch()
    )
WHERE work_id IN (SELECT id FROM works WHERE visibility = 'public');

-- 作品への5段階評価（星1〜5）。1ユーザー1作品1評価、上書き・取り消し可能
CREATE TABLE IF NOT EXISTS work_ratings (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_id text NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  score integer NOT NULL,
  created_at integer NOT NULL DEFAULT (unixepoch()),
  updated_at integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, work_id)
);
CREATE INDEX IF NOT EXISTS idx_work_ratings_work ON work_ratings (work_id);
