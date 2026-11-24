-- AI 生成度（来歴）と作品公開のためのスキーマ追加
ALTER TABLE works ADD COLUMN description text NOT NULL DEFAULT '';
ALTER TABLE works ADD COLUMN visibility text NOT NULL DEFAULT 'private';
ALTER TABLE works ADD COLUMN public_slug text;
ALTER TABLE works ADD COLUMN published_at integer;
ALTER TABLE works ADD COLUMN show_provenance integer NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_works_public_slug ON works (public_slug);

CREATE TABLE IF NOT EXISTS doc_provenance (
  unit_id text PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  segments text NOT NULL DEFAULT '[]',
  updated_at integer NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS published_snapshots (
  work_id text PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,
  content_hash text NOT NULL,
  breakdown text NOT NULL DEFAULT '{}',
  policy_version text NOT NULL DEFAULT 'prov-1',
  published_at integer NOT NULL DEFAULT (unixepoch())
);
